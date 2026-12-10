import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import Claim from '../models/Claim.js';
import { verifyToken } from '../middleware/auth.js';
import { requirePermission } from '../utils/permissions.js';
import { applyLimitToRegistration } from '../utils/amountHelper.js';
import { expenseRules, isHostCompanyPairing, isValidCollectionMethodForPairing } from '../utils/expenseRules.js';
import { caseEvents } from '../events.js';
import Settlement from '../models/Settlement.js';
import User from '../models/User.js';
import { saveWithSequentialId } from '../utils/sequentialId.js';
import { resolveProcessType, PROCESS_TYPE_ERROR_MESSAGE } from '../utils/processType.js';
import { checkExpenseTypeRules } from '../utils/expenseTypeRules.js';
import { writeAudit, auditRecordEdit } from '../utils/audit.js';
import { registerLifecycleRoutes, checkStatusChange, checkStatusPermission, checkSupportEditable, cleanReason, STATUS_AUDIT_ACTION } from '../utils/recordLifecycle.js';
import ProcessingItem from '../models/ProcessingItem.js';
import { isPostApproval, processingAfterStatusChange, afterLegacyProcessing, syncPlannedAmount, CANCELLED, ON_HOLD } from '../utils/processing.js';

const router = express.Router();

export const buildClaimQuery = (id) => {
  if (mongoose.Types.ObjectId.isValid(id)) {
    return {
      $or: [
        { _id: new mongoose.Types.ObjectId(id) },
        { _id: id },
        { claim_id: id }
      ]
    };
  }
  return { claim_id: id };
};

registerLifecycleRoutes(router, { Model: Claim, buildQuery: buildClaimQuery, kind: 'claim', codeField: 'claim_id', label: '請求' });

router.get('/', verifyToken, requirePermission('VIEW_RECORDS'), async (req, res) => {
  try {
    let query = {};
    if (req.user.role === 'support') {
      const currentUser = await User.findById(req.user.id).select('username').lean();
      const usernames = [req.user.username, currentUser?.username].filter(Boolean);
      query.registered_by = { $in: usernames };
    }

    if (req.query.isHostCompanyCase !== undefined) {
      query.isHostCompanyCase = req.query.isHostCompanyCase === 'true';
    }

    // 取消は初期表示では隠す（?includeCancelled=true で表示）
    if (req.query.includeCancelled !== 'true') {
      query.status = { $ne: CANCELLED };
    }

    const claims = await Claim.find(query).sort({ createdAt: -1 });
    res.json(claims);
  } catch (error) {
    console.error('Error fetching claims:', error);
    res.status(500).json({ message: 'Server error fetching claims' });
  }
});

router.get('/:id', verifyToken, requirePermission('VIEW_RECORDS'), async (req, res) => {
  try {
    const claim = await Claim.findOne(buildClaimQuery(req.params.id));
    if (!claim) return res.status(404).json({ message: 'Claim not found' });

    // Enforce data isolation for support role: only own registered claims
    if (req.user.role === 'support') {
      const currentUser = await User.findById(req.user.id).select('username').lean();
      const usernames = [req.user.username, currentUser?.username].filter(Boolean);
      const isOwner = usernames.includes(claim.registered_by);

      if (!isOwner) {
        return res.status(403).json({ error: 'Forbidden: you do not have permission to access this claim' });
      }
    }

    res.json(claim);
  } catch (error) {
    console.error('Error fetching claim:', error);
    res.status(500).json({ message: 'Server error fetching claim' });
  }
});

const claimSchemaZod = z.object({
  full_name: z.string().min(1, 'Full name is required').max(200),
  staff_id: z.string().min(1, 'Staff ID is required').max(100),
  location: z.string().min(1, 'Location is required').max(200),
  branch_farm_name: z.string().max(200).optional().nullable(),
  partner_id: z.string().max(100).optional().nullable(),
  partner_name: z.string().max(200).optional().nullable(),
  partner_industry: z.string().max(200).optional().nullable(),
  visa_status: z.string().max(100).optional().nullable(),
  visa_available_time: z.string().max(100).optional().nullable(),

  expense_type: z.string().min(1, 'Expense type is required').max(100),
  advancer_category: z.string().min(1, 'Advancer category is required').max(100),
  payment_process_types: z.string().max(100).optional(), // decided on the server from 立替者 × 負担先
  bearing_party: z.string().min(1, 'Bearing party is required').max(100),
  expense_amount: z.number().min(0),
  actual_amount: z.number().min(0).optional().nullable(), // 実費
  limit_amount: z.number().min(0).optional().nullable(), // 上限 shown on the screen
  additional_fields: z.array(z.object({
    name: z.string().max(100),
    type: z.string().max(20).optional(),
    value: z.union([z.string().max(1000), z.number()]).optional().nullable()
  })).max(30).optional(),
  payer_name: z.string().max(200).optional().or(z.literal('')),
  target_category: z.enum(['staff', 'farm', 'other']).optional().or(z.literal('')),
  target_name: z.string().max(200).optional().or(z.literal('')),
  installment_requested: z.boolean().optional(),
  installment_memo: z.string().max(2000).optional().or(z.literal('')),
  attachments: z.array(z.object({ file: z.string().max(500), docType: z.string().max(50) })).max(50).optional(),
  type_details: z.record(z.string().max(50), z.union([z.string().max(1000), z.number()])).optional(),
  occurrence_date: z.coerce.date().optional().nullable().or(z.literal('')),
  expense_period_start: z.string().optional().nullable(),
  expense_period_end: z.string().optional().nullable(),
  bill_receipt_url: z.array(z.string().max(500)).optional(),
  remarks: z.string().max(5000).optional().nullable(),
  sender: z.string().max(200).optional().nullable().or(z.literal('')),
  recipient: z.string().max(200).optional().nullable().or(z.literal('')),
  departure: z.string().max(200).optional().nullable().or(z.literal('')),
  destination: z.string().max(200).optional().nullable().or(z.literal('')),
  transport_method: z.string().max(100).optional().nullable().or(z.literal('')),

  total_expense_amount: z.number().min(0),
  currency: z.string().default('JPY'),
  settlement_method: z.string().max(100).optional().nullable(),
  expected_settlement_date: z.string().optional().nullable(),
  collection_method: z.string().max(100).optional().nullable(),
  installment_plan: z.string().max(100).optional().nullable(),
  installment_count: z.number().min(1),
  collection_start_month: z.string().min(1, 'Collection start month is required').max(20),
  monthly_deduction: z.number().min(0),
  labor_consent: z.boolean().optional(),
  isHostCompanyCase: z.boolean().optional(),
  hasAccountNotification: z.boolean().optional(),
  hasSupportNotification: z.boolean().optional(),
  messages: z.array(z.object({
    text: z.string().max(5000),
    date: z.coerce.date().optional(),
    author: z.string().max(100).optional(),
    readBySupport: z.boolean().optional()
  })).optional(),
  supportUpdatedFields: z.array(z.string().max(100)).optional(),
  registered_by: z.string().max(100).optional().nullable(),
  registered_by_role: z.string().max(50).optional().nullable()
});

router.post('/', requirePermission('CREATE_STAFF_CLAIM'), async (req, res) => {
  try {
    const validatedData = claimSchemaZod.parse(req.body);


    // 経費設定 (費用種別マスタ): 有効/無効・金額必須・添付必須・必須の追加入力項目
    const typeRuleError = await checkExpenseTypeRules(validatedData, validatedData.bill_receipt_url);
    if (typeRuleError) {
      return res.status(400).json({ message: typeRuleError });
    }

    // 処理区分 is decided here from 立替者 × 負担先; a value sent by the client is not trusted
    const processType = await resolveProcessType(validatedData.advancer_category, validatedData.bearing_party);
    if (!processType) {
      return res.status(400).json({ message: PROCESS_TYPE_ERROR_MESSAGE });
    }
    validatedData.payment_process_types = processType;

    // 郵送費など: 処理金額 = MIN(実費, 上限). Over-limit amounts are accepted; only the limit is processed.
    await applyLimitToRegistration(validatedData, ['total_expense_amount', 'final_total_amount']);

    const hostCompanyPairing = isHostCompanyPairing(validatedData.advancer_category, validatedData.bearing_party);
    if (hostCompanyPairing) {
      validatedData.isHostCompanyCase = true;
      if (validatedData.collection_method && !isValidCollectionMethodForPairing(validatedData.collection_method, validatedData.advancer_category, validatedData.bearing_party)) {
        return res.status(400).json({ 
          message: 'ホスト会社案件（VC ↔ Farm）の回収方法は「銀行振込」または「農場への直接回収」である必要があります。' 
        });
      }
    }

    // labor_consent (checkbox) is stored as consentRecorded / consentDate
    const { labor_consent, ...claimFields } = validatedData;
    if (labor_consent) {
      claimFields.consentRecorded = true;
      claimFields.consentDate = new Date();
    }

    // claim_id is auto-numbered (CLM-YYYY-NNNN); retried if two registrations race for the same number
    const savedClaim = await saveWithSequentialId(Claim, 'claim_id', 'CLM', (claim_id) => ({
      ...claimFields,
      claim_id,
      registered_by: req.user?.username || validatedData.registered_by || 'support_user',
      registered_by_role: req.user?.role || validatedData.registered_by_role || 'support',
      status: 'Pending',
      hasAccountNotification: true
    }));
    caseEvents.emit('CASE_REGISTERED', savedClaim);
    await writeAudit({ kind: 'claim', id: savedClaim._id, code: savedClaim.claim_id, action: 'CREATE', req, after: { expense_type: savedClaim.expense_type, expense_amount: savedClaim.expense_amount, payment_process_types: savedClaim.payment_process_types } });
    res.status(201).json(savedClaim);
  } catch (error) {
    console.error('Error saving claim:', error);
    if (error instanceof z.ZodError) {
      return res.status(400).json({ message: 'Validation error', errors: error.issues || error.errors });
    }
    res.status(500).json({ message: 'Failed to save claim' });
  }
});
// 物理削除は admin が「申請中」の請求にだけ使える。それ以外は取消（POST /:id/cancel）を使う
router.delete('/:id', requirePermission('DELETE_RECORD'), async (req, res) => {
  try {
    const claimId = req.params.id;
    const existing = await Claim.findOne(buildClaimQuery(claimId));
    if (!existing) {
      return res.status(404).json({ message: 'Claim not found' });
    }
    const hasItems = await ProcessingItem.exists({ 'source.kind': 'claim', 'source.id': String(existing._id) });
    if (req.user.role !== 'admin' || isPostApproval(existing.status) || existing.status === CANCELLED || hasItems) {
      return res.status(409).json({ message: '削除はできません。「取消」を使ってください（削除は管理者が申請中の請求にだけ使えます）' });
    }
    const deletedClaim = await Claim.findOneAndDelete(buildClaimQuery(claimId));
    await writeAudit({ kind: 'claim', id: existing._id, code: existing.claim_id, action: 'DELETE', req, before: { status: existing.status, expense_type: existing.expense_type, expense_amount: existing.expense_amount } });
    res.json({ message: 'Claim deleted successfully', deletedClaim });
  } catch (error) {
    console.error('Error deleting claim:', error);
    res.status(500).json({ message: 'Server error deleting claim' });
  }
});
router.put('/:id', requirePermission('EDIT_RECORD'), async (req, res) => {
  try {
    const existing = await Claim.findOne(buildClaimQuery(req.params.id));
    if (!existing) {
      return res.status(404).json({ message: 'Claim not found' });
    }
    if (existing.status === CANCELLED) {
      return res.status(409).json({ message: '取消済みの請求は編集できません' });
    }
    const editError = checkSupportEditable(req.user, existing);
    if (editError) {
      return res.status(editError.code).json({ message: editError.message });
    }

    if (req.user.role === 'support') {
      const currentUser = await User.findById(req.user.id).select('username').lean();
      const usernames = [req.user.username, currentUser?.username].filter(Boolean);
      if (!usernames.includes(existing.registered_by)) {
        return res.status(403).json({ error: 'Forbidden: you do not have permission to modify this claim' });
      }
    }

    const validatedData = claimSchemaZod.partial().parse(req.body);
    if (validatedData.advancer_category || validatedData.bearing_party || validatedData.collection_method) {
      const adv = validatedData.advancer_category || existing.advancer_category;
      const bear = validatedData.bearing_party || existing.bearing_party;
      const col = validatedData.collection_method || existing.collection_method;
      if (isHostCompanyPairing(adv, bear)) {
        validatedData.isHostCompanyCase = true;
        if (col && !isValidCollectionMethodForPairing(col, adv, bear)) {
          return res.status(400).json({ 
            message: 'ホスト会社案件（VC ↔ Farm）の回収方法は「銀行振込」または「農場への直接回収」である必要があります。' 
          });
        }
      }
    }

    if (validatedData.advancer_category || validatedData.bearing_party) {
      const processType = await resolveProcessType(
        validatedData.advancer_category || existing.advancer_category,
        validatedData.bearing_party || existing.bearing_party
      );
      if (!processType) {
        return res.status(400).json({ message: PROCESS_TYPE_ERROR_MESSAGE });
      }
      validatedData.payment_process_types = processType;
    } else if (req.user.role === 'support') {
      delete validatedData.payment_process_types;
    }

    const updatedClaim = await Claim.findOneAndUpdate(
      buildClaimQuery(req.params.id),
      validatedData,
      { new: true, runValidators: true }
    );
    if (!updatedClaim) {
      return res.status(404).json({ message: 'Claim not found' });
    }
    await auditRecordEdit({ kind: 'claim', beforeDoc: existing.toObject(), afterDoc: updatedClaim.toObject(), changedKeys: Object.keys(validatedData), req, code: updatedClaim.claim_id });
    await syncPlannedAmount(updatedClaim, 'claim', existing.expense_amount);
    res.json(updatedClaim);
  } catch (error) {
    console.error('Error updating claim:', error);
    res.status(500).json({ message: 'Server error updating claim' });
  }
});

router.patch('/:id/status', requirePermission('VIEW_RECORDS'), async (req, res) => {
  try {
    const { status, statusMessage, newMessage, clearSupportUpdatedFields, hasSupportNotification, hasAccountNotification } = req.body;
    if (!status) {
      return res.status(400).json({ message: 'Status is required' });
    }
    // Support role may only resubmit
    if (req.user.role === 'support' && status !== 'RESUBMITTED') {
      return res.status(403).json({ message: 'Support role may only set status to RESUBMITTED' });
    }

    const existing = await Claim.findOne(buildClaimQuery(req.params.id));
    if (!existing) {
      return res.status(404).json({ message: 'Claim not found' });
    }

    if (req.user.role === 'support') {
      const currentUser = await User.findById(req.user.id).select('username').lean();
      const usernames = [req.user.username, currentUser?.username].filter(Boolean);
      if (!usernames.includes(existing.registered_by)) {
        return res.status(403).json({ error: 'Forbidden: you do not have permission to update this claim' });
      }
    }

    const permissionError = checkStatusPermission(req.user, existing, status);
    if (permissionError) {
      return res.status(permissionError.code).json({ message: permissionError.message });
    }

    // 差戻し・却下は理由必須。保留・取消は専用の操作で行う
    const reason = cleanReason(statusMessage) || cleanReason(newMessage?.text);
    const statusError = checkStatusChange(existing, status, reason);
    if (statusError) {
      return res.status(statusError.code).json({ message: statusError.message });
    }

    let updateQuery = { $set: { status } };
    if (status === 'RETURNED_FOR_CORRECTION') {
      Object.assign(updateQuery.$set, { returnReason: reason, returnedBy: req.user.username || '', returnedAt: new Date() });
    }
    if (statusMessage !== undefined) {
      updateQuery.$set.statusMessage = statusMessage;
    }
    if (clearSupportUpdatedFields) {
      updateQuery.$set.supportUpdatedFields = [];
    }
    if (hasSupportNotification) {
      updateQuery.$set.hasSupportNotification = true;
    }
    if (hasAccountNotification) {
      updateQuery.$set.hasAccountNotification = true;
    }
    
    if (newMessage) {
      // Whitelist fields to prevent arbitrary subdocument injection
      const { text, date, author } = newMessage;
      updateQuery.$push = { messages: { text, date, author } };
    }

    const updatedClaim = await Claim.findOneAndUpdate(
      buildClaimQuery(req.params.id),
      updateQuery,
      { new: true }
    );
    
    if (!updatedClaim) {
      return res.status(404).json({ message: 'Claim not found' });
    }
    
    // 承認したときに精算・回収の処理を作る
    await processingAfterStatusChange(updatedClaim, 'claim', status, req);
    if (existing.status !== updatedClaim.status) {
      await writeAudit({ kind: 'claim', id: updatedClaim._id, code: updatedClaim.claim_id, action: STATUS_AUDIT_ACTION[status] || 'STATUS_CHANGE', req, before: { status: existing.status }, after: { status: updatedClaim.status }, comment: reason });
    }

    caseEvents.emit('CASE_UPDATED', updatedClaim);
    
    res.json(updatedClaim);
  } catch (error) {
    console.error('Error updating claim status:', error);
    res.status(500).json({ message: 'Server error updating status' });
  }
});

router.post('/:id/messages', verifyToken, requirePermission('VIEW_RECORDS'), async (req, res) => {
  try {
    const { text } = req.body;
    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ message: 'Message text is required' });
    }
    if (text.length > 5000) {
      return res.status(400).json({ message: 'Message text cannot exceed 5000 characters' });
    }

    const existing = await Claim.findOne(buildClaimQuery(req.params.id));
    if (!existing) {
      return res.status(404).json({ message: 'Claim not found' });
    }

    if (req.user.role === 'support') {
      const currentUser = await User.findById(req.user.id).select('username').lean();
      const usernames = [req.user.username, currentUser?.username].filter(Boolean);
      if (!usernames.includes(existing.registered_by)) {
        return res.status(403).json({ error: 'Forbidden: you do not have permission to post messages to this claim' });
      }
    }

    const role = req.user.role;
    const author = role === 'support' ? 'support_user' : role === 'account' ? 'account_user' : req.user.username;

    const updatedClaim = await Claim.findOneAndUpdate(
      buildClaimQuery(req.params.id),
      {
        $push: {
          messages: {
            text,
            author,
            date: new Date()
          }
        },
        $set: {
          hasSupportNotification: role !== 'support',
          hasAccountNotification: role === 'support'
        }
      },
      { returnDocument: 'after' }
    );

    if (!updatedClaim) {
      return res.status(404).json({ message: 'Claim not found' });
    }

    caseEvents.emit('CASE_UPDATED', updatedClaim);

    res.status(201).json(updatedClaim.messages);
  } catch (error) {
    console.error('Error adding message:', error);
    res.status(500).json({ message: 'Server error adding message' });
  }
});

router.post('/:id/deduct-term', requirePermission('UPDATE_PROCESSING'), async (req, res) => {
  try {
    const claimId = req.params.id;
    const existingClaim = await Claim.findOne(buildClaimQuery(claimId));
    if (!existingClaim) {
      return res.status(404).json({ message: 'Claim not found' });
    }
    if (existingClaim.status === CANCELLED || existingClaim.status === ON_HOLD) {
      return res.status(409).json({ message: '取消・保留中の請求は天引きできません' });
    }

    // Increment paidTerms
    existingClaim.paidTerms = (existingClaim.paidTerms || 0) + 1;
    
    // Find next pending record and mark it DEDUCTED
    if (existingClaim.installment_records && existingClaim.installment_records.length > 0) {
      const nextPending = existingClaim.installment_records.find(r => r.status === 'PENDING');
      if (nextPending) {
        nextPending.status = 'DEDUCTED';
      }
    }

    // Recalculate pending terms
    const totalTerms = existingClaim.installment_count || 1;
    if (existingClaim.paidTerms >= totalTerms) {
      existingClaim.status = 'Completed';
    } else {
      existingClaim.status = 'Processing';
    }

    await existingClaim.save();
    await afterLegacyProcessing(existingClaim, 'claim', req, 'COLLECTION', existingClaim.monthly_deduction);
    caseEvents.emit('CASE_UPDATED', existingClaim);

    res.status(200).json({ message: 'Term deducted successfully', claim: existingClaim });
  } catch (error) {
    console.error('Error deducting term:', error);
    res.status(500).json({ message: 'Server error deducting term' });
  }
});

// Create a settlement for a claim
router.post('/:id/settle', requirePermission('UPDATE_PROCESSING'), async (req, res) => {
  try {
    const claimId = req.params.id;
    const {
      payeeName,
      paymentMethod,
      destinationDetails,
      financials,
      transactionRefId,
      paymentDate,
      proofDocument,
      isConfirmed
    } = req.body;
    const processedBy = req.user.username;

    if (!isConfirmed) {
      return res.status(400).json({ message: 'Settlement must be confirmed' });
    }

    // Verify claim exists
    const existingClaim = await Claim.findOne(buildClaimQuery(claimId));
    if (!existingClaim) {
      return res.status(404).json({ message: 'Claim not found' });
    }
    if (existingClaim.status === 'Completed') {
      return res.status(409).json({ message: 'Claim is already settled and cannot be re-settled' });
    }
    if (existingClaim.status === CANCELLED || existingClaim.status === ON_HOLD) {
      return res.status(409).json({ message: '取消・保留中の請求は精算できません' });
    }

    // Validate financial amounts are positive numbers
    const financialsSchema = z.object({
      claimAmount: z.number().positive(),
      deductions: z.number().min(0),
      netPayable: z.number().positive()
    });
    const financialsParsed = financialsSchema.safeParse(financials);
    if (!financialsParsed.success) {
      return res.status(400).json({ error: financialsParsed.error.flatten() });
    }

    // Verify financials with floating point tolerance
    const calculatedNet = financials.claimAmount - (financials.deductions || 0);
    if (Math.abs(calculatedNet - financials.netPayable) > 0.01) {
      return res.status(400).json({ message: 'Net payable mismatch' });
    }

    const settlement = new Settlement({
      caseId: claimId,
      processedBy,
      payeeName,
      paymentMethod,
      destinationDetails,
      financials,
      transactionRefId,
      paymentDate,
      proofDocument,
      isConfirmed,
      auditLog: [{
        action: 'Settlement Created',
        user: processedBy
      }]
    });

    await settlement.save();

    // Update claim status and installment progress
    existingClaim.paidTerms = (existingClaim.paidTerms || 0) + 1;
    
    // Find next pending record and mark it DEDUCTED
    if (existingClaim.installment_records && existingClaim.installment_records.length > 0) {
      const nextPending = existingClaim.installment_records.find(r => r.status === 'PENDING');
      if (nextPending) {
        nextPending.status = 'DEDUCTED';
      }
    }

    // Parse total terms from installment_count
    const totalTerms = existingClaim.installment_count || 1;
    
    if (existingClaim.paidTerms >= totalTerms) {
      existingClaim.status = 'Completed';
    } else {
      existingClaim.status = 'Processing';
    }
    
    await existingClaim.save();
    await afterLegacyProcessing(existingClaim, 'claim', req, 'SETTLEMENT', financials.netPayable);

    res.status(201).json({ message: 'Settlement processed successfully', settlement });
  } catch (error) {
    console.error('Error processing settlement:', error);
    res.status(500).json({ message: 'Server error processing settlement' });
  }
});

router.all('/:id/messages/read', verifyToken, requirePermission('VIEW_RECORDS'), async (req, res) => {
  try {
    const existing = await Claim.findOne(buildClaimQuery(req.params.id));
    if (!existing) return res.status(404).json({ message: 'Claim not found' });

    if (req.user.role === 'support') {
      const currentUser = await User.findById(req.user.id).select('username').lean();
      const usernames = [req.user.username, currentUser?.username].filter(Boolean);
      if (!usernames.includes(existing.registered_by)) {
        return res.status(403).json({ error: 'Forbidden: you do not have permission to access messages for this claim' });
      }
    }

    const updatedClaim = await Claim.findOneAndUpdate(
      buildClaimQuery(req.params.id),
      {
        $set: {
          'messages.$[].readBySupport': true,
          hasSupportNotification: false
        }
      },
      { returnDocument: 'after' }
    );
    if (!updatedClaim) return res.status(404).json({ message: 'Claim not found' });
    res.status(200).json(updatedClaim.messages || []);
  } catch (error) {
    res.status(500).json({ message: 'Error marking messages as read' });
  }
});

export default router;
