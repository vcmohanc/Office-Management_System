import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import Case from '../models/Case.js';
import Settlement from '../models/Settlement.js';
import { verifyToken, requireRole } from '../middleware/auth.js';
import { applyLimitToRegistration } from '../utils/amountHelper.js';
import { expenseRules, isHostCompanyPairing, isValidCollectionMethodForPairing } from '../utils/expenseRules.js';
import { caseEvents } from '../events.js';
import * as ledgerController from '../controllers/settlementLedgerController.js';
import { generateLedgerForCase } from '../utils/calc_settlement.js';
import User from '../models/User.js';
import { saveWithSequentialId } from '../utils/sequentialId.js';
import { resolveProcessType, PROCESS_TYPE_ERROR_MESSAGE } from '../utils/processType.js';
import { checkExpenseTypeRules } from '../utils/expenseTypeRules.js';

const router = express.Router();

export const buildCaseQuery = (id) => {
  if (mongoose.Types.ObjectId.isValid(id)) {
    return {
      $or: [
        { _id: new mongoose.Types.ObjectId(id) },
        { _id: id },
        { case_id: id }
      ]
    };
  }
  return { case_id: id };
};

router.get('/:caseId/ledger', requireRole('admin', 'account'), ledgerController.getLedger);
router.put('/:caseId/terms/:termNo/pay', requireRole('admin', 'account'), ledgerController.payTerm);
router.put('/:caseId/terms/:termNo/amount', requireRole('admin', 'account'), ledgerController.updateTermAmount);
router.get('/:caseId/payments', requireRole('admin', 'account'), ledgerController.getPayments);
router.put('/:caseId/pay-remaining', requireRole('admin', 'account'), ledgerController.payRemainingBalance);

const caseSchemaZod = z.object({
  case_type: z.string().min(1).max(100),
  staff_name: z.string().min(1).max(200),
  staff_id: z.string().min(1).max(100),
  location: z.string().min(1).max(200),
  branch_farm_name: z.string().max(200).optional().nullable().or(z.literal('')),
  partner_id: z.string().max(100).optional().nullable().or(z.literal('')),
  partner_name: z.string().max(200).optional().nullable().or(z.literal('')),
  partner_industry: z.string().max(200).optional().nullable().or(z.literal('')),
  hostCompany: z.string().max(200).optional().nullable().or(z.literal('')),
  visa_status: z.string().max(100).optional().nullable().or(z.literal('')),
  visa_available_time: z.coerce.date().optional().nullable().or(z.literal('')),
  expense_type: z.string().min(1).max(100),
  advancer_category: z.string().min(1).max(100),
  payment_process_type: z.string().max(100).optional(), // decided on the server from 立替者 × 負担先
  bearing_party: z.string().min(1).max(100),
  expense_amount: z.number().min(0),
  actual_amount: z.number().min(0).optional().nullable(), // 実費
  limit_amount: z.number().min(0).optional().nullable(), // 上限 shown on the screen
  additional_fields: z.array(z.object({
    name: z.string().max(100),
    type: z.string().max(20).optional(),
    value: z.union([z.string().max(1000), z.number()]).optional().nullable()
  })).max(30).optional(),
  occurrence_date: z.coerce.date().optional().nullable().or(z.literal('')),
  expense_period_start: z.coerce.date(),
  expense_period_end: z.coerce.date(),
  sender: z.string().max(200).optional().nullable().or(z.literal('')),
  recipient: z.string().max(200).optional().nullable().or(z.literal('')),
  departure: z.string().max(200).optional().nullable().or(z.literal('')),
  destination: z.string().max(200).optional().nullable().or(z.literal('')),
  transport_method: z.string().max(100).optional().nullable().or(z.literal('')),
  receipts: z.array(z.string().max(500)).optional(),
  remark: z.string().max(5000).optional().nullable().or(z.literal('')),
  total_expense: z.number(),
  currency: z.string().default('JPY'),
  previous_unsettled_balance: z.number().default(0),
  includeBalance: z.boolean().default(false),
  final_total_amount: z.number(),
  settlement_method: z.string().min(1).max(100),
  expected_settlement_date: z.coerce.date(),
  collection_method: z.string().min(1).max(100),
  installment_plan: z.string().min(1).max(100),
  installment_count: z.number().min(1),
  collection_start_month: z.string().min(1).max(20),
  monthly_deduction: z.number().min(0),
  payroll_month: z.string().max(20).optional().nullable().or(z.literal('')),
  settlement_note: z.string().max(2000).optional().nullable().or(z.literal('')),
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

router.get('/', verifyToken, requireRole('admin', 'account', 'support'), async (req, res) => {
  try {
    let query = {};
    if (req.user.role === 'support') {
      const currentUser = await User.findById(req.user.id).select('username').lean();
      const usernames = [req.user.username, currentUser?.username].filter(Boolean);
      query.registered_by = { $in: usernames };
    }

    if (req.query.case_type) {
      query.case_type = req.query.case_type;
    }
    if (req.query.isHostCompanyCase !== undefined) {
      query.isHostCompanyCase = req.query.isHostCompanyCase === 'true';
    }

    const cases = await Case.find(query).sort({ createdAt: -1 });
    res.json(cases);
  } catch (error) {
    console.error('Error fetching cases:', error);
    res.status(500).json({ message: 'Server error fetching cases' });
  }
});

router.get('/:id', verifyToken, requireRole('admin', 'account', 'support'), async (req, res) => {
  try {
    const caseItem = await Case.findOne(buildCaseQuery(req.params.id));
    if (!caseItem) return res.status(404).json({ message: 'Case not found' });

    // Enforce data isolation for support role: only own registered cases
    if (req.user.role === 'support') {
      const currentUser = await User.findById(req.user.id).select('username').lean();
      const usernames = [req.user.username, currentUser?.username].filter(Boolean);
      const isOwner = usernames.includes(caseItem.registered_by);

      if (!isOwner) {
        return res.status(403).json({ error: 'Forbidden: you do not have permission to access this case' });
      }
    }

    res.json(caseItem);
  } catch (error) {
    console.error('Error fetching case:', error);
    res.status(500).json({ message: 'Error fetching case' });
  }
});
router.post('/', requireRole('admin', 'account', 'support'), async (req, res) => {
  try {
    // Validate request
    const validatedData = caseSchemaZod.parse(req.body);
    

    // 経費設定 (費用種別マスタ): 有効/無効・金額必須・添付必須・必須の追加入力項目
    const typeRuleError = await checkExpenseTypeRules(validatedData, validatedData.receipts);
    if (typeRuleError) {
      return res.status(400).json({ message: typeRuleError });
    }

    // 処理区分 is decided here from 立替者 × 負担先; a value sent by the client is not trusted
    const processType = await resolveProcessType(validatedData.advancer_category, validatedData.bearing_party);
    if (!processType) {
      return res.status(400).json({ message: PROCESS_TYPE_ERROR_MESSAGE });
    }
    validatedData.payment_process_type = processType;

    // 郵送費など: 処理金額 = MIN(実費, 上限). Over-limit amounts are accepted; only the limit is processed.
    await applyLimitToRegistration(validatedData, ['total_expense', 'final_total_amount']);

    const hostCompanyPairing = isHostCompanyPairing(validatedData.advancer_category, validatedData.bearing_party);
    if (hostCompanyPairing) {
      validatedData.isHostCompanyCase = true;
      validatedData.case_type = 'Host Company Case';
      if (validatedData.collection_method && !isValidCollectionMethodForPairing(validatedData.collection_method, validatedData.advancer_category, validatedData.bearing_party)) {
        return res.status(400).json({ 
          message: 'ホスト会社案件（VC ↔ Farm）の回収方法は「銀行振込」または「農場への直接回収」である必要があります。' 
        });
      }
    } else if (validatedData.isHostCompanyCase === undefined) {
      validatedData.isHostCompanyCase = validatedData.case_type === 'Host Company Case';
    }

    // labor_consent (checkbox) is stored as consentRecorded / consentDate
    const { labor_consent, ...caseFields } = validatedData;
    if (labor_consent) {
      caseFields.consentRecorded = true;
      caseFields.consentDate = new Date();
    }

    // case_id is auto-numbered (CAS-YYYY-NNNN); retried if two registrations race for the same number
    const newCase = await saveWithSequentialId(Case, 'case_id', 'CAS', (case_id) => ({
      ...caseFields,
      case_id,
      registered_by: req.user?.username || validatedData.registered_by || 'account_user',
      registered_by_role: req.user?.role || validatedData.registered_by_role || 'account',
      hasSupportNotification: true
    }));
    
    // Generate ledger and payment terms automatically
    await generateLedgerForCase(newCase);
    
    caseEvents.emit('CASE_REGISTERED', newCase);
    
    res.status(201).json(newCase);
  } catch (error) {
    console.error('Error creating case:', error);
    if (error?.name === 'ZodError') {
      return res.status(400).json({ message: 'Validation error: ' + error.errors.map(e => `${e.path.join('.')}: ${e.message}`).join(', '), errors: error.errors });
    }
    res.status(400).json({ message: 'Error creating case' });
  }
});
router.put('/:id', requireRole('admin', 'account', 'support'), async (req, res) => {
  try {
    const existing = await Case.findOne(buildCaseQuery(req.params.id));
    if (!existing) {
      return res.status(404).json({ message: 'Case not found' });
    }

    if (req.user.role === 'support') {
      const currentUser = await User.findById(req.user.id).select('username').lean();
      const usernames = [req.user.username, currentUser?.username].filter(Boolean);
      if (!usernames.includes(existing.registered_by)) {
        return res.status(403).json({ error: 'Forbidden: you do not have permission to modify this case' });
      }
    }

    const validatedData = caseSchemaZod.partial().parse(req.body);

    if (validatedData.advancer_category || validatedData.bearing_party || validatedData.collection_method) {
      const adv = validatedData.advancer_category || existing.advancer_category;
      const bear = validatedData.bearing_party || existing.bearing_party;
      const col = validatedData.collection_method || existing.collection_method;
      if (isHostCompanyPairing(adv, bear)) {
        validatedData.isHostCompanyCase = true;
        validatedData.case_type = 'Host Company Case';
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
      validatedData.payment_process_type = processType;
    } else if (req.user.role === 'support') {
      delete validatedData.payment_process_type;
    }

    const updatedCase = await Case.findOneAndUpdate(
      buildCaseQuery(req.params.id),
      validatedData,
      { new: true, runValidators: true }
    );
    if (!updatedCase) {
      return res.status(404).json({ message: 'Case not found' });
    }
    res.json(updatedCase);
  } catch (error) {
    console.error('Error updating case:', error);
    res.status(500).json({ message: 'Server error updating case' });
  }
});

router.patch('/:id/status', requireRole('admin', 'account', 'support'), async (req, res) => {
  try {
    const { status, statusMessage, newMessage, clearSupportUpdatedFields, hasSupportNotification, hasAccountNotification } = req.body;
    if (!status) {
      return res.status(400).json({ message: 'Status is required' });
    }
    // Support role may only resubmit
    if (req.user.role === 'support' && status !== 'RESUBMITTED') {
      return res.status(403).json({ message: 'Support role may only set status to RESUBMITTED' });
    }

    const existing = await Case.findOne(buildCaseQuery(req.params.id));
    if (!existing) {
      return res.status(404).json({ message: 'Case not found' });
    }

    if (req.user.role === 'support') {
      const currentUser = await User.findById(req.user.id).select('username').lean();
      const usernames = [req.user.username, currentUser?.username].filter(Boolean);
      if (!usernames.includes(existing.registered_by)) {
        return res.status(403).json({ error: 'Forbidden: you do not have permission to update this case' });
      }
    }

    let updateQuery = { $set: { status } };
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

    const updatedCase = await Case.findOneAndUpdate(
      buildCaseQuery(req.params.id),
      updateQuery,
      { new: true }
    );
    
    if (!updatedCase) {
      return res.status(404).json({ message: 'Case not found' });
    }
    
    caseEvents.emit('CASE_UPDATED', updatedCase);
    
    res.json(updatedCase);
  } catch (error) {
    console.error('Error updating case status:', error);
    res.status(500).json({ message: 'Server error updating status' });
  }
});

// Create a settlement for a case
router.post('/:id/settle', requireRole('admin', 'account'), async (req, res) => {
  try {
    const caseId = req.params.id;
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

    if (!isConfirmed) {
      return res.status(400).json({ message: 'Settlement must be confirmed' });
    }

    const processedBy = req.user.username;

    // Verify case exists
    const existingCase = await Case.findOne(buildCaseQuery(caseId));
    if (!existingCase) {
      return res.status(404).json({ message: 'Case not found' });
    }
    if (existingCase.status === 'Completed') {
      return res.status(409).json({ message: 'Case is already settled and cannot be re-settled' });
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
      caseId,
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

    // Update case status and installment progress
    existingCase.paidTerms = (existingCase.paidTerms || 0) + 1;
    
    // Find next pending record and mark it DEDUCTED
    if (existingCase.installment_records && existingCase.installment_records.length > 0) {
      const nextPending = existingCase.installment_records.find(r => r.status === 'PENDING');
      if (nextPending) {
        nextPending.status = 'DEDUCTED';
      }
    }

    // Parse total terms
    const totalTerms = existingCase.installment_count || (existingCase.installmentPlan ? (existingCase.installmentPlan.match(/\d+/) ? parseInt(existingCase.installmentPlan.match(/\d+/)[0], 10) : 1) : 1);
    
    if (existingCase.paidTerms >= totalTerms) {
      existingCase.status = 'Completed';
    } else {
      existingCase.status = 'Processing';
    }
    
    await existingCase.save();

    res.status(201).json({ message: 'Settlement processed successfully', settlement });
  } catch (error) {
    console.error('Error processing settlement:', error);
    res.status(500).json({ message: 'Server error processing settlement' });
  }
});
router.delete('/:id', requireRole('admin', 'account'), async (req, res) => {
  try {
    const caseId = req.params.id;
    const deletedCase = await Case.findOneAndDelete(buildCaseQuery(caseId));
    if (!deletedCase) {
      return res.status(404).json({ message: 'Case not found' });
    }
    res.json({ message: 'Case deleted successfully', deletedCase });
  } catch (error) {
    console.error('Error deleting case:', error);
    res.status(500).json({ message: 'Server error deleting case' });
  }
});

router.post('/:id/deduct-term', requireRole('admin', 'account'), async (req, res) => {
  try {
    const caseId = req.params.id;
    const existingCase = await Case.findOne(buildCaseQuery(caseId));
    if (!existingCase) {
      return res.status(404).json({ message: 'Case not found' });
    }

    // Increment paidTerms
    existingCase.paidTerms = (existingCase.paidTerms || 0) + 1;
    
    // Find next pending record and mark it DEDUCTED
    if (existingCase.installment_records && existingCase.installment_records.length > 0) {
      const nextPending = existingCase.installment_records.find(r => r.status === 'PENDING');
      if (nextPending) {
        nextPending.status = 'DEDUCTED';
      }
    }

    // Recalculate pending terms
    const totalTerms = existingCase.installment_count || 1;
    if (existingCase.paidTerms >= totalTerms) {
      existingCase.status = 'Completed';
    } else {
      existingCase.status = 'Processing';
    }

    await existingCase.save();
    caseEvents.emit('CASE_UPDATED', existingCase);

    res.status(200).json({ message: 'Term deducted successfully', case: existingCase });
  } catch (error) {
    console.error('Error deducting term:', error);
    res.status(500).json({ message: 'Server error deducting term' });
  }
});

router.post('/:id/messages', verifyToken, requireRole('admin', 'account', 'support'), async (req, res) => {
  try {
    const { text } = req.body;
    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ message: 'Message text is required' });
    }
    if (text.length > 5000) {
      return res.status(400).json({ message: 'Message text cannot exceed 5000 characters' });
    }

    const existing = await Case.findOne(buildCaseQuery(req.params.id));
    if (!existing) {
      return res.status(404).json({ message: 'Case not found' });
    }

    if (req.user.role === 'support') {
      const currentUser = await User.findById(req.user.id).select('username').lean();
      const usernames = [req.user.username, currentUser?.username].filter(Boolean);
      if (!usernames.includes(existing.registered_by)) {
        return res.status(403).json({ error: 'Forbidden: you do not have permission to post messages to this case' });
      }
    }

    const role = req.user.role;
    const author = role === 'support' ? 'support_user' : role === 'account' ? 'account_user' : req.user.username;

    const updatedCase = await Case.findOneAndUpdate(
      buildCaseQuery(req.params.id),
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

    if (!updatedCase) {
      return res.status(404).json({ message: 'Case not found' });
    }

    caseEvents.emit('CASE_UPDATED', updatedCase);

    res.status(201).json(updatedCase.messages);
  } catch (error) {
    console.error('Error adding message:', error);
    res.status(500).json({ message: 'Server error adding message' });
  }
});

router.all('/:id/messages/read', verifyToken, requireRole('admin', 'account', 'support'), async (req, res) => {
  try {
    const existing = await Case.findOne(buildCaseQuery(req.params.id));
    if (!existing) return res.status(404).json({ message: 'Case not found' });

    if (req.user.role === 'support') {
      const currentUser = await User.findById(req.user.id).select('username').lean();
      const usernames = [req.user.username, currentUser?.username].filter(Boolean);
      if (!usernames.includes(existing.registered_by)) {
        return res.status(403).json({ error: 'Forbidden: you do not have permission to access messages for this case' });
      }
    }

    const updatedCase = await Case.findOneAndUpdate(
      buildCaseQuery(req.params.id),
      {
        $set: {
          'messages.$[].readBySupport': true,
          hasSupportNotification: false
        }
      },
      { returnDocument: 'after' }
    );
    if (!updatedCase) return res.status(404).json({ message: 'Case not found' });
    res.status(200).json(updatedCase.messages || []);
  } catch (error) {
    res.status(500).json({ message: 'Error marking messages as read' });
  }
});

export default router;
