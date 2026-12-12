import { useState, useEffect, useRef } from 'react';
import { Search, ChevronDown, Calendar, FileText, AlertTriangle, Image, Edit, X, Download, MessageSquare, Send } from 'lucide-react';
import { fileUrl } from '../../utils/fileUrl.js';
import { apiFetch } from '../../utils/apiFetch.js';
import toast from 'react-hot-toast';
import { targetCategoryLabel } from '../../utils/caseParties.js';
import { cancelRecord, holdRecord, resumeRecord, effectiveStatus, CANCELLED, ON_HOLD } from '../../utils/recordActions.js';
import { getStatusLabel } from '../../utils/recordStatus.js';
import LifecycleNotice from '../common/LifecycleNotice.jsx';
import RecordProcessingPanel from '../common/RecordProcessingPanel.jsx';
import { canDo } from '../../utils/permissions.js';
import { plannedMethodLabels } from '../../utils/processingPlan.js';
import { shownOrDash } from '../../constants.js';
import { 
  toJP, 
  normalizeOptionValue, 
  sortExpenseTypes, 
  isHostCompanyPairing, 
  classifyParty,
  TYPE_DETAIL_LABELS,
  PROCESS_TYPE_RULES
} from '../../utils/expenseRules.js';

// 承認後のステータス（server/utils/processing.js の POST_APPROVAL_STATUSES と同じ）
const POST_APPROVAL_STATUSES = ['APPROVED_FOR_PAYMENT', 'Approve for Payment', '支払承認', '承認済 for Payment', 'Payment 保留中', '処理中', 'Processing', 'processing', 'Completed', 'completed'];
const isPostApprovalStatus = (status) => POST_APPROVAL_STATUSES.includes(status);

// 一覧の「立替者」：名前（スタッフ・クライアント・社内ユーザー）があれば名前、無ければ区分
const payerLabel = (c) => {
  const category = c.advancer_category || c.advancerCategory;
  const name = c.payer_name || c.payerName;
  if (name && name !== 'VC') return name;
  return category ? toJP(category) : (name || '—');
};
const payerCategoryLabel = (c) => toJP(c.advancer_category || c.advancerCategory || '') || '';
const bearerCategoryLabel = (c) => toJP(c.bearing_party || c.bearingParty || '') || '';

// 一覧の「費用負担先」：区分と、クライアントのときは会社名
const bearerLabel = (c) => {
  const bearer = c.bearing_party || c.bearingParty;
  if (!bearer) return '—';
  const name = classifyParty(bearer) === 'FARM' ? (c.partner_name || c.partnerName) : '';
  return name ? `${toJP(bearer)}：${name}` : toJP(bearer);
};

export default function CaseList({ setActiveTab: onNavigate }) {
  const user = JSON.parse(localStorage.getItem('user')) || { role: 'admin', username: 'admin' };
  
  const [cases, setCases] = useState([]);
  const [claims, setClaims] = useState([]);
  const [loading, setLoading] = useState(true);

  // SSE Subscription & dynamic synchronization
  useEffect(() => {
    const token = localStorage.getItem('token');
    const apiUrl = import.meta.env.VITE_API_URL || '';
    let sse = null;
    let reconnectTimer = null;

    const connectSSE = () => {
      try {
        sse = new EventSource(`${apiUrl}/api/events?token=${token}`);

        sse.addEventListener('CASE_REGISTERED', (e) => {
          try {
            const newRecord = JSON.parse(e.data);
            if (newRecord.claim_id) {
              setClaims(prev => {
                if (prev.some(p => p._id === newRecord._id || p.claim_id === newRecord.claim_id)) return prev;
                return [newRecord, ...prev];
              });
            } else {
              setCases(prev => {
                if (prev.some(p => p._id === newRecord._id || p.case_id === newRecord.case_id)) return prev;
                return [newRecord, ...prev];
              });
            }
          } catch (err) {
            console.error('Error handling CASE_REGISTERED:', err);
          }
        });

        sse.addEventListener('CASE_UPDATED', (e) => {
          try {
            const updatedRecord = JSON.parse(e.data);
            const isClaimRec = Boolean(updatedRecord.claim_id || updatedRecord.claimId);
            const matchId = (item) => (
              item && (
                item._id === updatedRecord._id ||
                (item.claim_id && item.claim_id === updatedRecord.claim_id) ||
                (item.case_id && item.case_id === updatedRecord.case_id)
              )
            );

            if (isClaimRec) {
              setClaims(prev => prev.map(c => matchId(c) ? { ...c, ...updatedRecord, _isClaim: true } : c));
            } else {
              setCases(prev => prev.map(c => matchId(c) ? { ...c, ...updatedRecord, _isClaim: false } : c));
            }
            // Refresh open detail panel so new messages appear immediately
            setSelectedCase(prev => {
              if (prev && matchId(prev)) {
                return { 
                  ...prev, 
                  ...updatedRecord, 
                  _isClaim: prev._isClaim !== undefined ? prev._isClaim : isClaimRec,
                  messages: updatedRecord.messages || prev.messages 
                };
              }
              return prev;
            });
          } catch (err) {
            console.error('Error handling CASE_UPDATED:', err);
          }
        });

        sse.onerror = () => {
          if (sse) sse.close();
          clearTimeout(reconnectTimer);
          reconnectTimer = setTimeout(connectSSE, 5000);
        };
      } catch (err) {
        console.error('Failed to connect SSE:', err);
      }
    };

    connectSSE();

    // Periodic dynamic polling sync (every 15s) to guarantee freshness across all sessions
    const syncInterval = setInterval(() => {
      Promise.all([
        apiFetch('/api/cases?includeCancelled=true').then(res => res.json()).catch(() => null),
        apiFetch('/api/claims?includeCancelled=true').then(res => res.json()).catch(() => null)
      ]).then(([cData, clData]) => {
        if (Array.isArray(cData)) setCases(cData);
        if (Array.isArray(clData)) setClaims(clData);
      });
    }, 15000);

    return () => {
      if (sse) sse.close();
      clearTimeout(reconnectTimer);
      clearInterval(syncInterval);
    };
  }, []);
  
  // Use sessionStorage to set initial tab, then clear it
  const [activeTab, setActiveTab] = useState(() => {
    const savedTab = sessionStorage.getItem('caseListTab');
    if (savedTab && savedTab === 'Host Company') {
      sessionStorage.removeItem('caseListTab');
      return 'Host Company';
    }
    sessionStorage.removeItem('caseListTab');
    return 'Staff';
  });

  const [statusFilter, setStatusFilter] = useState('すべての状態');
  const [processingRefreshKey, setProcessingRefreshKey] = useState(0);
  const [expenseTypeFilter, setExpenseTypeFilter] = useState('すべての種類');
  const [processFilter, setProcessFilter] = useState('すべての処理区分');
  const [registrantFilter, setRegistrantFilter] = useState('');
  const [payerFilter, setPayerFilter] = useState('');
  const [bearerFilter, setBearerFilter] = useState('');
  const [expenseTypeOptions, setExpenseTypeOptions] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilterStart, setDateFilterStart] = useState('');
  const [dateFilterEnd, setDateFilterEnd] = useState('');
  const [selectedCase, setSelectedCase] = useState(null);
  
  const [isEditing, setIsEditing] = useState(false);
  const [editData, setEditData] = useState({});
  const [previewImage, setPreviewImage] = useState(null);
  const [actionModal, setActionModal] = useState(null); // { type: 'REJECTED'|'RETURNED_FOR_CORRECTION', comment: '' }
  const [chatInput, setChatInput] = useState('');
  const [isSendingMsg, setIsSendingMsg] = useState(false);
  const chatEndRef = useRef(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [selectedCase?.messages?.length]);

  const handleSendMessage = async () => {
    const text = chatInput.trim();
    if (!text || !selectedCase || isSendingMsg) return;
    setIsSendingMsg(true);
    setChatInput('');
    // 一覧で付けた _isClaim があればそれを使う（案件の種類が 'Staff Case' でも請求とは限らない）
    const isClaim = typeof selectedCase._isClaim === 'boolean' ? selectedCase._isClaim : Boolean(selectedCase.claim_id || selectedCase.claimId || (selectedCase.type === 'Staff Case'));
    const caseId = selectedCase._id || selectedCase.id || selectedCase.claim_id || selectedCase.case_id;
    const endpoint = isClaim
      ? `/api/claims/${caseId}/messages`
      : `/api/cases/${caseId}/messages`;
    try {
      let response = await apiFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify({ 
          text, 
          author: user.role === 'support' ? 'support_user' : (user.role === 'admin' ? 'admin' : 'account_user') 
        })
      });

      // If not found, attempt fallback to the alternative endpoint
      if (!response.ok && response.status === 404) {
        const altEndpoint = isClaim
          ? `/api/cases/${caseId}/messages`
          : `/api/claims/${caseId}/messages`;
        const altResponse = await apiFetch(altEndpoint, {
          method: 'POST',
          body: JSON.stringify({ 
            text, 
            author: user.role === 'support' ? 'support_user' : (user.role === 'admin' ? 'admin' : 'account_user') 
          })
        });
        if (altResponse.ok) {
          response = altResponse;
        }
      }

      if (response.ok) {
        const updatedMessages = await response.json();
        setSelectedCase(prev => prev ? { ...prev, _isClaim: isClaim, messages: updatedMessages } : prev);
        if (isClaim) {
          setClaims(prev => prev.map(c => (c._id === caseId || c.claim_id === caseId) ? { ...c, messages: updatedMessages } : c));
        } else {
          setCases(prev => prev.map(c => (c._id === caseId || c.case_id === caseId) ? { ...c, messages: updatedMessages } : c));
        }
      } else {
        const errJson = await response.json().catch(() => ({}));
        console.error('Failed to send message:', response.status, errJson);
        toast.error('メッセージの送信に失敗しました。');
        setChatInput(text);
      }
    } catch (err) {
      console.error('Error sending message:', err);
      toast.error('エラーが発生しました。');
      setChatInput(text);
    } finally {
      setIsSendingMsg(false);
    }
  };

  const handleViewDetails = async (caseObj) => {
    setSelectedCase(caseObj);
    setIsEditing(false);
    setChatInput('');

    // 一覧で付けた _isClaim があればそれを使う（案件の種類が 'Staff Case' でも請求とは限らない）
    const isClaim = typeof caseObj._isClaim === 'boolean' ? caseObj._isClaim : Boolean(caseObj.claim_id || caseObj.claimId || (caseObj.type === 'Staff Case'));
    const caseId = caseObj._id || caseObj.id || caseObj.claim_id || caseObj.case_id;
    const endpoint = isClaim ? `/api/claims/${caseId}` : `/api/cases/${caseId}`;

    // Always fetch fresh details so messages are never hidden or lost in any situation
    // 見つかったほうのAPIで案件か請求かを決め直す（推測が外れて別のAPIで見つかった場合も正しく扱う）
    let foundAsClaim = isClaim;
    apiFetch(endpoint)
      .then(async res => {
        if (!res.ok && res.status === 404) {
          const altEndpoint = isClaim ? `/api/cases/${caseId}` : `/api/claims/${caseId}`;
          const altRes = await apiFetch(altEndpoint);
          if (!altRes.ok) return null;
          foundAsClaim = !isClaim;
          return altRes.json();
        }
        return res.ok ? res.json() : null;
      })
      .then(freshData => {
        if (freshData && Array.isArray(freshData.messages)) {
          setSelectedCase(prev => {
            if (prev && (prev._id === caseId || prev.claim_id === caseId || prev.case_id === caseId)) {
              return { ...prev, ...freshData, _isClaim: foundAsClaim, messages: freshData.messages };
            }
            return prev;
          });
          const updater = foundAsClaim ? setClaims : setCases;
          updater(prev => prev.map(item => (item._id === caseId || item.claim_id === caseId || item.case_id === caseId) ? { ...item, ...freshData, _isClaim: foundAsClaim, messages: freshData.messages } : item));
        }
      })
      .catch(err => console.error('Error fetching fresh case details:', err));

    if (user.role !== 'support' && caseObj.hasAccountNotification) {
      try {
        await apiFetch(endpoint, {
          method: 'PUT',
          body: JSON.stringify({ hasAccountNotification: false }),
        });
        
        const updateState = (items) => items.map(c => c._id === caseObj._id ? { ...c, hasAccountNotification: false } : c);
        if (isClaim) setClaims(updateState);
        else setCases(updateState);
        
        setSelectedCase(prev => prev ? { ...prev, hasAccountNotification: false } : prev);
      } catch (err) {
        console.error('Error clearing notification', err);
      }
    }
    
    if (user.role === 'support' && (caseObj.hasSupportNotification || (caseObj.messages && caseObj.messages.some(m => !m.readBySupport)))) {
      // Clear support notification flag
      if (caseObj.hasSupportNotification) {
        apiFetch(endpoint, {
          method: 'PUT',
          body: JSON.stringify({ hasSupportNotification: false })
        }).catch(err => console.error('Failed to clear support notification', err));
        
        const updateState = (items) => items.map(c => c._id === caseObj._id ? { ...c, hasSupportNotification: false } : c);
        if (isClaim) setClaims(updateState);
        else setCases(updateState);
        setSelectedCase(prev => prev ? { ...prev, hasSupportNotification: false } : prev);
      }

      // Mark messages as read safely without ever overwriting messages with undefined
      if (caseObj.messages && caseObj.messages.some(m => !m.readBySupport)) {
        const msgEndpoint = `${endpoint}/messages/read`;
        apiFetch(msgEndpoint, {
          method: 'POST'
        })
        .then(res => res.ok ? res.json() : null)
        .then(resMessages => {
          if (Array.isArray(resMessages) && resMessages.length > 0) {
            const updater = isClaim ? setClaims : setCases;
            updater(prev => prev.map(item => item._id === caseObj._id ? { ...item, messages: resMessages } : item));
            setSelectedCase(prev => prev && prev._id === caseObj._id ? { ...prev, messages: resMessages } : prev);
          }
        })
        .catch(err => console.error('Failed to mark messages as read', err));
      }
    }
  };

  const handleFileClick = (e, fileUrl) => {
    const baseUrl = fileUrl.split('?')[0];
    if (baseUrl.match(/\.(jpeg|jpg|gif|png|webp|pdf)$/i)) {
      e.preventDefault();
      setPreviewImage(fileUrl);
    }
  };

  const handleEditClick = () => {
    setEditData({
      expense_type: selectedCase.expense_type,
      total_expense: selectedCase.displayTotal,
      type_details: { ...(selectedCase.type_details || {}) },
      additional_fields: (selectedCase.additional_fields || []).map(f => ({ ...f })),
      receipts: selectedCase.receipts || selectedCase.bill_receipt_url || []
    });
    setIsEditing(true);
  };

  const handleFileUpload = async (e) => {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;

    const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];
    const MAX_SIZE = 2 * 1024 * 1024; // 2 MB

    const validFiles = [];
    for (const file of files) {
      if (!ALLOWED_TYPES.includes(file.type)) {
        toast.error(`ファイル形式が無効です: ${file.name}。JPG、PNG、PDFファイルのみアップロード可能です。`);
        e.target.value = '';
        return;
      }
      if (file.size > MAX_SIZE) {
        toast.error(`ファイルサイズが大きすぎます: ${file.name}。1ファイルの最大サイズは2MBです。`);
        e.target.value = '';
        return;
      }
      validFiles.push(file);
    }

    const formData = new FormData();
    validFiles.forEach(file => {
      formData.append('files', file);
    });

    try {
      const response = await apiFetch('/api/upload', {
        method: 'POST',
        body: formData,
      });

      if (response.ok) {
        const data = await response.json();
        setEditData(prev => ({
          ...prev,
          receipts: [...(prev.receipts || []), ...data.fileNames]
        }));
      } else {
        console.error('Failed to upload files');
      }
    } catch (error) {
      console.error('Error uploading files:', error);
    }
  };

  const removeFile = (fileIndex) => {
    setEditData(prev => ({
      ...prev,
      receipts: prev.receipts.filter((_, i) => i !== fileIndex)
    }));
  };

  const handleSaveEdit = async () => {
    if (!editData.receipts || editData.receipts.length === 0) {
      toast.error('請求書/領収書の添付は必須です。');
      return;
    }

    const isClaim = selectedCase._isClaim;
    const endpoint = isClaim ? `/api/claims/${selectedCase._id}` : `/api/cases/${selectedCase._id}`;

    // Map properties back to their correct names based on isClaim
    const payload = {};
    const editedAmount = parseFloat(editData.total_expense) || 0;
    if (isClaim) {
      // Claim fields (server/models/Claim.js)
      payload.expense_type = editData.expense_type;
      payload.expense_amount = editedAmount;
      payload.total_expense_amount = editedAmount;
      payload.type_details = editData.type_details;
      payload.additional_fields = editData.additional_fields;
      payload.bill_receipt_url = editData.receipts;
    } else {
      // Case fields: the edited value is the expense amount; the final total adds any carried-over balance
      payload.expense_type = editData.expense_type;
      payload.expense_amount = editedAmount;
      payload.total_expense = editedAmount;
      payload.final_total_amount = editedAmount + (selectedCase.includeBalance ? (selectedCase.previous_unsettled_balance || 0) : 0);
      payload.type_details = editData.type_details;
      payload.additional_fields = editData.additional_fields;
      payload.receipts = editData.receipts;
    }

    if (user.role === 'support') {
      const updatedFields = [];
      if (editData.expense_type !== selectedCase.expense_type) updatedFields.push('expense_type');
      if (parseFloat(editData.total_expense) !== selectedCase.displayTotal) updatedFields.push('total_expense');
      if (JSON.stringify(editData.type_details || {}) !== JSON.stringify(selectedCase.type_details || {})) updatedFields.push('type_details');
      if (JSON.stringify(editData.additional_fields || []) !== JSON.stringify(selectedCase.additional_fields || [])) updatedFields.push('additional_fields');
      
      const oldReceipts = selectedCase.receipts || selectedCase.bill_receipt_url || [];
      const newReceipts = editData.receipts || [];
      const receiptsChanged = oldReceipts.length !== newReceipts.length || oldReceipts.some((r, i) => r !== newReceipts[i]);
      if (receiptsChanged) updatedFields.push('receipts');

      if (updatedFields.length > 0) {
        payload.hasAccountNotification = true;
        const previousUpdatedFields = selectedCase.supportUpdatedFields || [];
        payload.supportUpdatedFields = Array.from(new Set([...previousUpdatedFields, ...updatedFields]));
      }
    } else {
      payload.hasSupportNotification = true;
    }

    const noteAuthor = user.role === 'support' ? 'support_user' : (user.role === 'admin' ? 'admin' : 'account_user');
    if (editData.short_note && editData.short_note.trim() !== '') {
      payload.messages = [
        ...(selectedCase.messages || []),
        {
          text: editData.short_note.trim(),
          date: new Date().toISOString(),
          author: noteAuthor
        }
      ];
      if (user.role !== 'support') {
        payload.hasSupportNotification = true;
      } else {
        payload.hasAccountNotification = true;
      }
    }

    try {
      const response = await apiFetch(`${endpoint}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      
      if (response.ok) {
        // Only an applicant (support) edit is a resubmission; 経理/admin edits keep the current status.
        // The note is already saved by the PUT above (payload.messages), so it is not sent again here.
        const isResubmission = user.role === 'support';
        const newStatus = isResubmission ? 'RESUBMITTED' : selectedCase.status;
        if (isResubmission) {
          const statusEndpoint = isClaim
            ? `/api/claims/${selectedCase._id}/status`
            : `/api/cases/${selectedCase._id}/status`;
          await apiFetch(statusEndpoint, {
            method: 'PATCH',
            body: JSON.stringify({
              status: newStatus,
              hasAccountNotification: true,
              clearSupportUpdatedFields: true
            })
          });
        }

        const mappedUpdated = {
          ...selectedCase,
          ...payload,
          status: newStatus,
          displayStatus: isResubmission ? '再提出済み' : selectedCase.displayStatus,
          displayTotal: editedAmount,
          expense_type: editData.expense_type,
          receipts: isClaim ? undefined : editData.receipts,
          bill_receipt_url: isClaim ? editData.receipts : undefined,
          hasAccountNotification: payload.hasAccountNotification !== undefined ? payload.hasAccountNotification : selectedCase.hasAccountNotification,
          supportUpdatedFields: payload.supportUpdatedFields !== undefined ? payload.supportUpdatedFields : selectedCase.supportUpdatedFields
        };

        if (isClaim) {
          setClaims(prev => prev.map(c => c._id === selectedCase._id ? { ...c, ...payload, status: newStatus } : c));
        } else {
          setCases(prev => prev.map(c => c._id === selectedCase._id ? { ...c, ...payload, status: newStatus } : c));
        }
        setSelectedCase(mappedUpdated);
        setIsEditing(false);
        toast.success(isResubmission ? '再提出しました。' : '更新しました。');
      } else {
        console.error('Failed to update record');
        toast.error('更新に失敗しました。');
      }
    } catch (error) {
      console.error('Error updating record', error);
    }
  };

  const handleUpdateStatus = async (newステータス, comment = '') => {
    if (!selectedCase) return;

    const author = user.role === 'support' ? 'support_user' : (user.role === 'admin' ? 'admin' : 'account_user');
    const newMessage = comment.trim()
      ? { text: comment.trim(), author, date: new Date().toISOString() }
      : null;

    const isClaim = selectedCase._isClaim;
    const endpoint = isClaim ? `/api/claims/${selectedCase._id}/status` : `/api/cases/${selectedCase._id}/status`;

    const updateFn = (c) => {
      if (c._id === selectedCase._id) {
        const updatedMessages = c.messages ? [...c.messages] : [];
        if (newMessage) updatedMessages.push(newMessage);
        return { 
          ...c, 
          status: newステータス, 
          statusMessage: comment.trim() || c.statusMessage, 
          messages: updatedMessages, 
          supportUpdatedFields: [] 
        };
      }
      return c;
    };

    if (isClaim) {
      setClaims(prev => prev.map(updateFn));
    } else {
      setCases(prev => prev.map(updateFn));
    }

    setSelectedCase(prev => {
      const updatedMessages = prev.messages ? [...prev.messages] : [];
      if (newMessage) updatedMessages.push(newMessage);
      return { 
        ...prev, 
        status: newステータス, 
        statusMessage: comment.trim() || prev?.statusMessage, 
        messages: updatedMessages, 
        supportUpdatedFields: [] 
      };
    });

    try {
      const res = await apiFetch(`${endpoint}`, {
        method: 'PATCH',
        body: JSON.stringify({ 
          status: newステータス, 
          newMessage, 
          statusMessage: comment.trim() || undefined,
          clearSupportUpdatedFields: true, 
          hasSupportNotification: user.role !== 'support',
          hasAccountNotification: user.role === 'support'
        })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.message || '状態の更新に失敗しました');
        await reloadRecords();
        return null;
      }
      if (data) applyServerRecord(data, isClaim);
      return res;
    } catch (err) {
      console.error('Failed to update status', err);
      toast.error('状態の更新に失敗しました');
      await reloadRecords();
      return null;
    }
  };

  // サーバーから返ってきた最新の値を一覧と詳細に反映する
  const applyServerRecord = (data, isClaim) => {
    const merge = (c) => (c._id === data._id ? { ...c, ...data } : c);
    if (isClaim) setClaims(prev => prev.map(merge));
    else setCases(prev => prev.map(merge));
    setSelectedCase(prev => (prev && prev._id === data._id ? { ...prev, ...data } : prev));
    setProcessingRefreshKey(k => k + 1);
  };

  const reloadRecords = async () => {
    const [cData, clData] = await Promise.all([
      apiFetch('/api/cases?includeCancelled=true').then(res => res.json()).catch(() => null),
      apiFetch('/api/claims?includeCancelled=true').then(res => res.json()).catch(() => null)
    ]);
    if (Array.isArray(cData)) setCases(cData);
    if (Array.isArray(clData)) setClaims(clData);
    setSelectedCase(prev => {
      if (!prev) return prev;
      const fresh = (prev._isClaim ? clData : cData)?.find?.(x => x._id === prev._id);
      return fresh ? { ...prev, ...fresh } : prev;
    });
  };

  // 取消・保留・保留解除（理由はダイアログで入力）
  const runLifecycleAction = async (e, record, action) => {
    e?.stopPropagation?.();
    const data = await action(record);
    if (data) applyServerRecord(data, Boolean(record._isClaim));
  };

  const openActionModal = (type) => {
    setActionModal({ type, comment: '' });
  };

  const submitActionModal = () => {
    if (!actionModal || !actionModal.comment.trim()) return;
    handleUpdateStatus(actionModal.type, actionModal.comment);
    setActionModal(null);
  };

  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const filterOld拒否 = (c) => {
    if (c.status === '拒否' || c.status === 'REJECTED') {
      let rejectDate = c.updatedAt ? new Date(c.updatedAt) : new Date(c.createdAt || Date.now());
      if (c.messages && c.messages.length > 0) {
        const lastMsgDate = new Date(c.messages[c.messages.length - 1].date);
        if (!isNaN(lastMsgDate.getTime())) {
          rejectDate = lastMsgDate;
        }
      }
      return rejectDate >= thirtyDaysAgo;
    }
    return true;
  };

  const isCaseRegisteredBySupport = (caseItem) => {
    if (!caseItem) return false;
    
    const regBy = caseItem.registered_by || caseItem.registeredBy || caseItem.created_by || caseItem.createdBy;
    const regRole = caseItem.registered_by_role || caseItem.registeredByRole || caseItem.created_by_role || caseItem.createdByRole;
    
    if (regBy) {
      const regByLower = String(regBy).toLowerCase();
      if (regByLower === 'support_user' || regByLower.includes('support') || regByLower === 'サポート部門') {
        return true;
      }
      if (regByLower === 'account_user' || regByLower.includes('account') || regByLower === '経理部門' || regByLower === 'admin') {
        return false;
      }
    }
    
    if (regRole) {
      const regRoleLower = String(regRole).toLowerCase();
      if (regRoleLower === 'support' || regRoleLower.includes('support')) {
        return true;
      }
      if (regRoleLower === 'account' || regRoleLower === 'admin') {
        return false;
      }
    }
    
    if (caseItem._isClaim || caseItem.claim_id || caseItem.claimId) {
      return true;
    }
    
    if (caseItem.type === 'Staff Case' || caseItem.case_type === 'Staff Case') {
      return true;
    }
    
    return false;
  };

  const getCollectionTerms = (c) => {
    const advancer = c.advancer_category || c.advancerCategory;
    const rawMethod = advancer === 'Staff'
      ? (c.settlement_method || c.settlementMethod || c.collection_method || c.collectionMethod)
      : (c.collection_method || c.collectionMethod || c.settlement_method || c.settlementMethod);
    
    // 処理区分は、立替者×費用負担先で自動判定された値（payment_process_type）をそのまま見せる。
    // 古いデータで値がないときだけ、精算・回収の方法で代わりにする。
    const processType = c.payment_process_type || c.payment_process_types;
    let method = '会社経費（VC負担）';
    if (processType) {
      method = toJP(processType) || processType;
    } else if (rawMethod && rawMethod !== 'Select Method' && rawMethod !== '方法を選択') {
      method = toJP(rawMethod) || rawMethod;
    }
    
    let plan = c.installment_plan || c.installmentPlan;
    if (!plan) {
      const count = c.installment_count || c.installmentCount;
      plan = count && count > 1 ? `${count}回払い` : '一括払い';
    } else {
      const m = String(plan).match(/(\d+)\s*month/i);
      if (m) {
        plan = `${m[1]}回払い`;
      } else if (String(plan).toLowerCase() === 'custom') {
        const count = c.installment_count || c.installmentCount;
        plan = count && count > 1 ? `${count}回払い` : '一括払い';
      } else {
        plan = toJP(plan) || plan;
      }
    }

    return { method, plan };
  };

  // Map Cases
  const mappedCases = cases.filter(filterOld拒否).map(c => {
    const isHost = c.isHostCompanyCase || c.case_type === 'Host Company Case' || isHostCompanyPairing(c.advancer_category || c.advancerCategory, c.bearing_party || c.bearingParty);
    const collectionTerms = getCollectionTerms(c);
    return {
      ...c,
      _isClaim: false,
      type: isHost ? 'Host Company Case' : (c.case_type || 'Office Case'),
      displayId: c.case_id || c.caseId || `#CAS-${(c._id || '').slice(-6).toUpperCase()}`,
      displayDate: new Date(c.occurrence_date || c.expensePeriodStart || c.expense_period_start || c.createdAt).toLocaleDateString('ja-JP'),
      displayName: shownOrDash(c.staffName, c.staff_name),
      displayTotal: c.finalTotal || c.totalExpense || c.total_expense || c.final_total_amount || 0,
      currencySymbol: c.currency === 'JPY' ? '¥' : '$',
      expense_type: c.expenseType || c.expense_type || '—',
      collectionTerms,
      registered_by: c.registered_by || 'account_user',
      registered_by_role: c.registered_by_role || 'account',
    };
  });

  // Map Claims
  const mappedClaims = claims.filter(filterOld拒否).map(c => {
    const isHost = c.isHostCompanyCase || c.case_type === 'Host Company Case' || isHostCompanyPairing(c.advancer_category || c.advancerCategory, c.bearing_party || c.bearingParty);
    const collectionTerms = getCollectionTerms(c);
    return {
      ...c,
      _isClaim: true,
      type: isHost ? 'Host Company Case' : 'Staff Case',
      displayId: c.claim_id || c.claimId || `#CLM-${(c._id || '').slice(-6).toUpperCase()}`,
      displayDate: new Date(c.occurrence_date || c.expensePeriodStart || c.expense_period_start || c.createdAt).toLocaleDateString('ja-JP'),
      displayName: shownOrDash(c.fullName, c.full_name),
      displayTotal: c.expenseAmount || c.expense_amount || c.totalExpense金額 || c.total_expense_amount || 0,
      currencySymbol: c.currency === 'JPY' ? '¥' : '$',
      expense_type: c.expenseType || c.expense_type || '—',
      collectionTerms,
      registered_by: c.registered_by || c.registeredBy || '',
      registered_by_role: c.registered_by_role || 'support',
    };
  });

  const getDisplayStatus = (status) => {
    if (['Pending', 'New', 'Registered', '保留中'].includes(status)) return '申請中';
    if (['REJECTED', '拒否'].includes(status)) return '却下';
    if (['RETURNED_FOR_CORRECTION', '保留中 Correction'].includes(status)) return '差戻し';
    if (['RESUBMITTED', '再提出済み'].includes(status)) return '再提出済み';
    if (status === ON_HOLD) return '保留';
    if (status === CANCELLED) return '取消';
    return getStatusLabel(status); // 完了・未処理など、英語のまま出さない
  };

  const allRecords = [...mappedCases, ...mappedClaims]
    .filter(c => {
      if (c.status && c.status.includes('完了')) return false;
      if (user.role === 'support') {
        const reg = c.registered_by || c.registeredBy;
        return reg === user.username;
      }
      // 保留中は保留前の状態で判定（承認後の保留は支払画面に出る）
      const statusForList = c.status === CANCELLED ? (c.statusBeforeCancel || 'Pending') : effectiveStatus(c);
      return !isPostApprovalStatus(statusForList);
    })
    .map(c => ({ ...c, displayStatus: getDisplayStatus(c.status) }));

  const baseFiltered = allRecords.filter(c => {
    const matchesStatus = statusFilter === 'すべての状態' || c.displayStatus === statusFilter;
    const matchesType = expenseTypeFilter === 'すべての種類' || 
      c.expense_type === expenseTypeFilter || 
      (c.expense_type || '').toLowerCase() === (expenseTypeFilter || '').toLowerCase() ||
      toJP(c.expense_type) === toJP(expenseTypeFilter);
    const matchesProcess = processFilter === 'すべての処理区分' || c.collectionTerms?.method === processFilter;
    const matchesRegistrant = !registrantFilter || c.registered_by === registrantFilter;
    const matchesPayer = !payerFilter || payerCategoryLabel(c) === payerFilter;
    const matchesBearer = !bearerFilter || bearerCategoryLabel(c) === bearerFilter;
    return matchesStatus && matchesType && matchesProcess && matchesRegistrant && matchesPayer && matchesBearer;
  });

  // 処理区分 filter options: the distinct values shown in the 処理区分 column
  // 処理区分の7ルール（グループ2）は常に出し、古いデータの値があれば後ろに足す
  const processOptions = [...new Set([
    ...PROCESS_TYPE_RULES.map(r => toJP(r.value) || r.value),
    ...allRecords.map(c => c.collectionTerms?.method).filter(Boolean)
  ])];
  // 申請者・立替者区分・費用負担先区分の絞り込みは、一覧にある値から選ぶ
  const distinctSorted = (values) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ja'));
  const registrantOptions = distinctSorted(allRecords.map(c => c.registered_by));
  const payerOptions = distinctSorted(allRecords.map(payerCategoryLabel));
  const bearerOptions = distinctSorted(allRecords.map(bearerCategoryLabel));
  // 申請者の案件一覧には承認後の案件も出るので、承認後の状態でも絞り込めるようにする
  const statusOptions = ['申請中', '却下', '差戻し', '再提出済み', '保留', '取消', ...(user.role === 'support' ? ['未処理', '処理中', '完了'] : [])];

  const officeCasesCount = baseFiltered.filter(c => c.type === 'Office Case').length;
  const staffCasesCount = baseFiltered.filter(c => c.type === 'Staff Case').length;
  const hostCompanyCasesCount = baseFiltered.filter(c => c.type === 'Host Company Case').length;
  const allCasesCount = officeCasesCount + staffCasesCount + hostCompanyCasesCount;

  const hasOfficeNotification = mappedCases.some(c => 
    c.type === 'Office Case' && (
      (user.role === 'support' && (c.registered_by === user.username) && (c.hasSupportNotification || (c.messages && c.messages.some(m => !m.readBySupport)))) ||
      (user.role !== 'support' && c.hasAccountNotification)
    )
  );

  const hasStaffNotification = mappedClaims.some(c => 
    (user.role === 'support' && (c.registered_by === user.username) && (c.hasSupportNotification || (c.messages && c.messages.some(m => !m.readBySupport)))) ||
    (user.role !== 'support' && c.hasAccountNotification)
  );

  const hasHostCompanyNotification = mappedCases.some(c => 
    c.type === 'Host Company Case' && (
      (user.role === 'support' && (c.registered_by === user.username) && (c.hasSupportNotification || (c.messages && c.messages.some(m => !m.readBySupport)))) ||
      (user.role !== 'support' && c.hasAccountNotification)
    )
  );

  const filteredRecords = baseFiltered.filter(c => {
    // サポートはクライアントのタブが無いので、自分の申請はすべて1つの一覧に出す
    const matchesTab = user.role === 'support' || activeTab === 'All' ||
      (activeTab === 'Host Company' ? c.type === 'Host Company Case' : (c.type === 'Staff Case' || c.type === 'Office Case'));
    const q = searchQuery.toLowerCase();
    const matchesSearch = !q ||
      (c.displayId || '').toLowerCase().includes(q) ||
      (c.displayName || '').toLowerCase().includes(q) ||
      (c.registered_by || '').toLowerCase().includes(q) ||
      payerLabel(c).toLowerCase().includes(q) ||
      bearerLabel(c).toLowerCase().includes(q) ||
      (c.expense_type || '').toLowerCase().includes(q) ||
      toJP(c.expense_type).toLowerCase().includes(q) ||
      (c.collectionTerms?.method || '').toLowerCase().includes(q) ||
      (c.collectionTerms?.plan || '').toLowerCase().includes(q);
    const recordDate = new Date(c.expensePeriodStart || c.expense_period_start || c.createdAt);
    const matchesDateStart = !dateFilterStart || recordDate >= new Date(dateFilterStart);
    const matchesDateEnd = !dateFilterEnd || recordDate <= new Date(dateFilterEnd + 'T23:59:59');
    return matchesTab && matchesSearch && matchesDateStart && matchesDateEnd;
  });

  useEffect(() => {
    if (selectedCase?._id) {
      sessionStorage.setItem('openCaseDetailId', selectedCase._id);
      sessionStorage.setItem('openCaseIsClaim', selectedCase._isClaim ? 'true' : 'false');
    } else {
      sessionStorage.removeItem('openCaseDetailId');
      sessionStorage.removeItem('openCaseIsClaim');
    }
  }, [selectedCase?._id, selectedCase?._isClaim]);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiFetch('/api/cases?includeCancelled=true').then(res => res.json()).catch(() => []),
      apiFetch('/api/claims?includeCancelled=true').then(res => res.json()).catch(() => []),
      apiFetch('/api/options').then(res => res.json()).catch(() => [])
    ]).then(([casesData, claimsData, optionsData]) => {
      setCases(casesData);
      setClaims(claimsData);
      
      const types = sortExpenseTypes(optionsData.filter(opt => opt.type === 'ExpenseType'));
      setExpenseTypeOptions(types);
      setLoading(false);

      // Restore and refresh currently open case detail (e.g. after refresh)
      const savedCaseId = sessionStorage.getItem('openCaseDetailId');
      const savedIsClaim = sessionStorage.getItem('openCaseIsClaim') === 'true';
      if (savedCaseId) {
        const found = (savedIsClaim ? claimsData : casesData).find(x => x._id === savedCaseId);
        if (found) {
          const isHost = found.isHostCompanyCase || found.case_type === 'Host Company Case' || isHostCompanyPairing(found.advancer_category || found.advancerCategory, found.bearing_party || found.bearingParty);
          setSelectedCase({
            ...found,
            _isClaim: savedIsClaim,
            type: isHost ? 'Host Company Case' : (savedIsClaim ? 'Staff Case' : (found.case_type || 'Office Case')),
            displayId: savedIsClaim ? (found.claim_id || found.claimId || `#CLM-${(found._id || '').slice(-6).toUpperCase()}`) : (found.case_id || found.caseId || `#CAS-${(found._id || '').slice(-6).toUpperCase()}`),
            displayDate: new Date(found.occurrence_date || found.expensePeriodStart || found.expense_period_start || found.createdAt).toLocaleDateString('ja-JP'),
            displayName: savedIsClaim ? shownOrDash(found.fullName, found.full_name) : shownOrDash(found.staffName, found.staff_name),
            displayTotal: savedIsClaim ? (found.expenseAmount || found.expense_amount || found.totalExpense金額 || found.total_expense_amount || 0) : (found.finalTotal || found.totalExpense || found.total_expense || found.final_total_amount || 0),
            currencySymbol: found.currency === 'JPY' ? '¥' : '$',
            expense_type: found.expenseType || found.expense_type || '—',
            registered_by: found.registered_by || (savedIsClaim ? 'support_user' : 'account_user'),
            registered_by_role: found.registered_by_role || (savedIsClaim ? 'support' : 'account'),
            messages: found.messages || []
          });
        }
      }
    });
  }, []);

  return (
    <div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12 space-y-6 pb-10">
      <h2 className="text-2xl font-bold text-[#162D50] mb-4">{user.role === 'support' ? '案件一覧' : '内容確認'}</h2>
      
      {/* Top Tabs */}
      <div className="bg-[#F2F4F7] p-1 rounded-md flex space-x-1 mb-4 border border-gray-200">
        <button 
          onClick={() => setActiveTab('Staff')}
          className={`relative flex-1 py-1.5 sm:py-2 text-xs sm:text-sm font-bold rounded-md transition-colors ${activeTab === 'Staff' ? 'text-white bg-[#0A192F] shadow-sm' : 'text-gray-500 hover:bg-gray-200'}`}>
          {user.role === 'support' ? 'すべて' : 'スタッフ'} <span className={`ml-2 px-2 py-0.5 rounded-full text-xs ${activeTab === 'Staff' ? 'bg-white text-[#0A192F]' : 'bg-gray-200 text-gray-600'}`}>{user.role === 'support' ? allCasesCount : staffCasesCount + officeCasesCount}</span>
          {(hasStaffNotification || hasOfficeNotification) && (
            <span className="absolute top-2 right-4 flex h-3 w-3" title="新しい更新があります">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
            </span>
          )}
        </button>
        {user.role !== 'support' && (
          <button 
            onClick={() => setActiveTab('Host Company')}
            className={`relative flex-1 py-1.5 sm:py-2 text-xs sm:text-sm font-bold rounded-md transition-colors ${activeTab === 'Host Company' ? 'text-white bg-[#0A192F] shadow-sm' : 'text-gray-500 hover:bg-gray-200'}`}>
            クライアント <span className={`ml-2 px-2 py-0.5 rounded-full text-xs ${activeTab === 'Host Company' ? 'bg-white text-[#0A192F]' : 'bg-gray-200 text-gray-600'}`}>{hostCompanyCasesCount}</span>
            {hasHostCompanyNotification && (
              <span className="absolute top-2 right-4 flex h-3 w-3" title="新しい更新があります">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
              </span>
            )}
          </button>
        )}
      </div>

      {/* Filter Bar */}
      <div className="bg-[#F8F9FA] border border-gray-200 rounded-md p-4 flex flex-col sm:flex-row sm:flex-wrap sm:items-end gap-3">
        <div className="w-full sm:basis-full">
          <label className="block text-xs font-bold text-gray-600 mb-1">検索</label>
          <div className="relative">
            <input type="text" placeholder="案件ID・名前で検索..." value={searchQuery} onChange={e => setSearchQuery(e.target.value)} className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-[#162D50]" />
            <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
          </div>
        </div>
        <div className="w-full sm:w-44">
          <label className="block text-xs font-bold text-gray-600 mb-1">状態</label>
          <div className="relative">
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="w-full pl-4 pr-10 py-2 border border-gray-300 rounded-md text-sm appearance-none focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-600">
              <option value="すべての状態">すべての状態</option>
              {statusOptions.map(status => (
                <option key={status} value={status}>{status}</option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 pointer-events-none" />
          </div>
        </div>
        <div className="w-full sm:w-44">
          <label className="block text-xs font-bold text-gray-600 mb-1">費用種別</label>
          <div className="relative">
            <select value={expenseTypeFilter} onChange={e => setExpenseTypeFilter(e.target.value)} className="w-full pl-4 pr-10 py-2 border border-gray-300 rounded-md text-sm appearance-none focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-600">
              <option value="すべての種類">すべての費用種別</option>
              {sortExpenseTypes(expenseTypeOptions).map(opt => (
                <option key={opt._id || opt.value} value={opt.value}>{toJP(opt.label)}</option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 pointer-events-none" />
          </div>
        </div>
        <div className="w-full sm:w-44">
          <label className="block text-xs font-bold text-gray-600 mb-1">処理区分</label>
          <div className="relative">
            <select value={processFilter} onChange={e => setProcessFilter(e.target.value)} className="w-full pl-4 pr-10 py-2 border border-gray-300 rounded-md text-sm appearance-none focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-600">
              <option value="すべての処理区分">すべての処理区分</option>
              {processOptions.map(m => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 pointer-events-none" />
          </div>
        </div>
        <div className="w-full sm:w-44">
          <label className="block text-xs font-bold text-gray-600 mb-1">申請者</label>
          <div className="relative">
            <select value={registrantFilter} onChange={e => setRegistrantFilter(e.target.value)} className="w-full pl-4 pr-10 py-2 border border-gray-300 rounded-md text-sm appearance-none focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-600">
              <option value="">すべての申請者</option>
              {registrantOptions.map(v => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 pointer-events-none" />
          </div>
        </div>
        <div className="w-full sm:w-44">
          <label className="block text-xs font-bold text-gray-600 mb-1">立替者区分</label>
          <div className="relative">
            <select value={payerFilter} onChange={e => setPayerFilter(e.target.value)} className="w-full pl-4 pr-10 py-2 border border-gray-300 rounded-md text-sm appearance-none focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-600">
              <option value="">すべての立替者区分</option>
              {payerOptions.map(v => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 pointer-events-none" />
          </div>
        </div>
        <div className="w-full sm:w-44">
          <label className="block text-xs font-bold text-gray-600 mb-1">費用負担先区分</label>
          <div className="relative">
            <select value={bearerFilter} onChange={e => setBearerFilter(e.target.value)} className="w-full pl-4 pr-10 py-2 border border-gray-300 rounded-md text-sm appearance-none focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-600">
              <option value="">すべての費用負担先区分</option>
              {bearerOptions.map(v => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 pointer-events-none" />
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="w-full sm:w-36">
            <label className="block text-xs font-bold text-gray-600 mb-1">開始日</label>
            <input type="date" value={dateFilterStart} onChange={e => setDateFilterStart(e.target.value)} className="w-full px-2 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-[#162D50]" />
          </div>
          <div className="w-full sm:w-36">
            <label className="block text-xs font-bold text-gray-600 mb-1">終了日</label>
            <input type="date" value={dateFilterEnd} onChange={e => setDateFilterEnd(e.target.value)} className="w-full px-2 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-[#162D50]" />
          </div>
        </div>
        {(searchQuery || dateFilterStart || dateFilterEnd || statusFilter !== 'すべての状態' || expenseTypeFilter !== 'すべての種類' || processFilter !== 'すべての処理区分' || registrantFilter || payerFilter || bearerFilter) && (
          <button onClick={() => { setSearchQuery(''); setDateFilterStart(''); setDateFilterEnd(''); setStatusFilter('すべての状態'); setExpenseTypeFilter('すべての種類'); setProcessFilter('すべての処理区分'); setRegistrantFilter(''); setPayerFilter(''); setBearerFilter(''); }} className="w-full sm:w-auto bg-gray-100 text-gray-700 px-4 py-2 rounded-md text-sm font-bold hover:bg-gray-200 transition-colors whitespace-nowrap h-[38px]">
            クリア
          </button>
        )}
      </div>

      {/* Data Table — Mobile cards */}
      <div className="block sm:hidden space-y-3">
        {loading ? (
          <div className="bg-white border border-gray-200 rounded-lg py-8 text-center text-gray-500 text-sm">読み込み中...</div>
        ) : filteredRecords.length === 0 ? (
          <div className="bg-white border border-gray-200 rounded-lg py-8 text-center text-gray-500 text-sm">案件が見つかりません.</div>
        ) : (
          filteredRecords.map(c => (
            <div key={c._id} className="bg-white border border-gray-200 rounded-lg p-4 shadow-sm">
              <div className="flex justify-between items-start mb-3">
                <span className="text-xs font-mono text-gray-500">{c.displayId}</span>
                <span className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
                  c.displayStatus === '差戻し' ? 'bg-orange-100 text-orange-700 border-orange-200' :
                  c.displayStatus === '却下' ? 'bg-red-100 text-red-700 border-red-200' :
                  c.displayStatus === '申請中' ? 'bg-blue-100 text-blue-700 border-blue-200' :
                  c.displayStatus === '再提出済み' ? 'bg-purple-100 text-purple-700 border-purple-200' :
                  'bg-gray-100 text-gray-700 border-gray-200'
                }`}>{c.displayStatus}</span>
              </div>
              <div className="font-bold text-gray-800 text-sm mb-0.5">{c.displayName}</div>
              <div className="text-xs text-gray-500 mb-2">{toJP(c.expense_type)} ・ 立替者：{payerLabel(c)} ・ 費用負担先：{bearerLabel(c)}</div>
              <div className="text-xs text-gray-400 mb-2">申請者：{c.registered_by || '—'}</div>
              <div className="flex justify-between items-center mb-2">
                <span className="text-xs text-gray-400">{c.displayDate}</span>
                <span className="font-bold text-gray-800 text-sm">{c.currencySymbol}{c.displayTotal.toLocaleString()}</span>
              </div>
              <div className="flex justify-between items-center text-xs text-gray-600 mb-3 bg-gray-50 px-2.5 py-1.5 rounded border border-gray-100">
                <span className="text-gray-400">処理区分</span>
                <span className="font-medium text-gray-700">{c.collectionTerms?.method || '会社経費（VC負担）'} ({c.collectionTerms?.plan || '一括払い'})</span>
              </div>
              <div className="flex items-center gap-4 pt-3 border-t border-gray-100">
                <div className="relative inline-block">
                  <button onClick={() => handleViewDetails(c)} className="text-[#162D50] font-bold hover:underline text-sm">
                    詳細を見る
                  </button>
                  {user.role === 'support' && (c.hasSupportNotification || (c.messages && c.messages.some(m => !m.readBySupport))) && (
                    <span className="absolute -top-1 -right-3 flex h-3 w-3" title="経理部門からの新しい更新">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
                    </span>
                  )}
                  {user.role !== 'support' && c.hasAccountNotification && (
                    <span className="absolute -top-1 -right-3 flex h-3 w-3" title="サポート部門が更新しました">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-3 w-3 bg-blue-500"></span>
                    </span>
                  )}
                </div>
                {c.status !== CANCELLED && canDo('CANCEL_RECORD') && !(user.role === 'support' && isPostApprovalStatus(effectiveStatus(c))) && (
                  <button onClick={(e) => runLifecycleAction(e, c, cancelRecord)} className="text-red-500 font-bold hover:underline text-sm">
                    取消
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Data Table — Desktop */}
      <div className="hidden sm:block bg-white border border-gray-200 rounded-md overflow-hidden overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead className="whitespace-nowrap">
            <tr className="bg-[#F8F9FA] border-b border-gray-200 text-xs font-bold text-gray-600">
              <th className="py-3 px-6">案件ID</th>
              <th className="py-3 px-6">発生日</th>
              <th className="py-3 px-6">申請者</th>
              <th className="py-3 px-6">スタッフ名</th>
              <th className="py-3 px-6">費用種別</th>
              <th className="py-3 px-6">立替者</th>
              <th className="py-3 px-6">費用負担先</th>
              <th className="py-3 px-6">合計金額</th>
              <th className="py-3 px-6">処理区分</th>
              <th className="py-3 px-6">状態</th>
              <th className="py-3 px-6">アクション</th>
            </tr>
          </thead>
          <tbody className="text-sm">
            {loading ? (
              <tr>
                <td colSpan="11" className="py-4 px-6 text-center text-gray-500">読み込み中...</td>
              </tr>
            ) : filteredRecords.length === 0 ? (
              <tr>
                <td colSpan="11" className="py-4 px-6 text-center text-gray-500">案件が見つかりません.</td>
              </tr>
            ) : (
              filteredRecords.map(c => (
                <tr key={c._id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="py-4 px-6 text-gray-600">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[#162D50]">{c.displayId}</span>
                      {activeTab === 'All' && (
                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold whitespace-nowrap ${
                          c.type === 'Staff Case' ? 'bg-blue-50 text-blue-700 border border-blue-200' :
                          c.type === 'Host Company Case' ? 'bg-purple-50 text-purple-700 border border-purple-200' :
                          'bg-gray-100 text-gray-700 border border-gray-200'
                        }`}>
                          {c.type === 'Staff Case' ? 'スタッフ' : c.type === 'Host Company Case' ? 'クライアント' : 'オフィス'}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-4 px-6 text-gray-600">
                    {c.displayDate}
                  </td>
                  <td className="py-4 px-6 text-gray-600">{c.registered_by || '—'}</td>
                  <td className="py-4 px-6 text-gray-800">{c.displayName}</td>
                  <td className="py-4 px-6 text-gray-600">{toJP(c.expense_type)}</td>
                  <td className="py-4 px-6 text-gray-600">{payerLabel(c)}</td>
                  <td className="py-4 px-6 text-gray-600">{bearerLabel(c)}</td>
                  <td className="py-4 px-6 font-bold text-gray-800">
                    {c.currencySymbol}{c.displayTotal.toLocaleString()}
                  </td>
                  <td className="py-4 px-6">
                    <div className="text-gray-800 font-medium whitespace-nowrap">
                      {c.collectionTerms?.method || '会社経費（VC負担）'}
                    </div>
                    <div className="text-xs text-gray-500 whitespace-nowrap mt-0.5">
                      {c.collectionTerms?.plan || '一括払い'}
                    </div>
                  </td>
                  <td className="py-4 px-6">
                    <span className={`px-3 py-1 rounded-full text-xs font-medium border ${
                      c.displayStatus === '差戻し' ? 'bg-orange-100 text-orange-700 border-orange-200' :
                      c.displayStatus === '却下' ? 'bg-red-100 text-red-700 border-red-200' :
                      c.displayStatus === '申請中' ? 'bg-blue-100 text-blue-700 border-blue-200' :
                      c.displayStatus === '再提出済み' ? 'bg-purple-100 text-purple-700 border-purple-200' :
                      'bg-gray-100 text-gray-700 border-gray-200'
                    }`}>
                      {c.displayStatus}
                    </span>
                  </td>
                  <td className="py-4 px-6">
                    <div className="flex items-center space-x-3">
                      <div className="relative inline-block">
                        <button
                          onClick={() => handleViewDetails(c)}
                          className="text-[#162D50] font-bold hover:underline"
                        >
                          詳細を見る
                        </button>
                        {user.role === 'support' && (c.hasSupportNotification || (c.messages && c.messages.some(m => !m.readBySupport))) && (
                            <span className="absolute -top-1 -right-3 flex h-3 w-3" title="経理部門からの新しい更新">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
                          </span>
                        )}
                        {user.role !== 'support' && c.hasAccountNotification && (
                            <span className="absolute -top-1 -right-3 flex h-3 w-3" title="サポート部門が更新しました">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-3 w-3 bg-blue-500"></span>
                          </span>
                        )}
                      </div>
                      {c.status !== CANCELLED && canDo('CANCEL_RECORD') && !(user.role === 'support' && isPostApprovalStatus(effectiveStatus(c))) && (
                        <button
                          onClick={(e) => runLifecycleAction(e, c, cancelRecord)}
                          className="text-red-500 font-bold hover:underline"
                        >
                          取消
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Case Detail Preview */}
      {selectedCase && (
        <div className="bg-[#F8F9FA] border border-gray-200 rounded-md mt-8">
          <div className="p-4 sm:p-6 border-b border-gray-200 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 bg-white rounded-t-md">
            <h3 className="text-[#162D50] text-lg font-bold">案件詳細プレビュー</h3>
            <div className="flex items-center flex-wrap gap-2">
              {selectedCase.missingReceipt && (
                <span className="bg-red-100 text-red-600 px-4 py-1.5 rounded-full text-sm font-medium border border-red-200">領収書不足</span>
              )}
              {isEditing ? (
                <>
                  <button onClick={() => setIsEditing(false)} className="text-gray-600 font-bold text-sm px-4 py-2 border border-gray-300 rounded-md hover:bg-gray-50 transition-colors">
                    キャンセル
                  </button>
                  <button onClick={handleSaveEdit} className="bg-[#0A192F] text-white font-bold text-sm px-4 py-2 rounded-md hover:bg-[#162D50] transition-colors">
                    再提出
                  </button>
                </>
              ) : (selectedCase.status === CANCELLED || !canDo('EDIT_RECORD')) ? null : (
                <button onClick={handleEditClick} className="flex items-center text-[#162D50] font-bold text-sm px-4 py-2 border border-[#162D50] rounded-md hover:bg-gray-50 transition-colors">
                  <Edit className="w-4 h-4 mr-2" />
                  編集
                </button>
              )}
              <button 
                onClick={() => setSelectedCase(null)} 
                className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors ml-1 cursor-pointer" 
                title="閉じる"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
          
          {[CANCELLED, ON_HOLD, 'RETURNED_FOR_CORRECTION'].includes(selectedCase.status) && (
            <div className="px-6 pt-5 bg-white">
              <LifecycleNotice record={selectedCase} />
            </div>
          )}
          <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-8 bg-white">
            {/* CASE INFORMATION */}
            <div>
              <h4 className="text-xs font-bold text-gray-500 mb-4 tracking-wider">案件情報</h4>
              <div className="space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-500">案件ID</span>
                  <span className="font-bold text-gray-800">{selectedCase.displayId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">スタッフ名</span>
                  <span className="font-bold text-gray-800">{selectedCase.displayName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">発生日</span>
                  <span className="font-bold text-gray-800">{selectedCase.displayDate}</span>
                </div>
                {selectedCase.payer_name && (
                  <div className="flex justify-between gap-4">
                    <span className="text-gray-500 shrink-0">立替者</span>
                    <span className="font-bold text-gray-800 text-right">{selectedCase.payer_name}</span>
                  </div>
                )}
                {(selectedCase.target_category || selectedCase.target_name) && (
                  <div className="flex justify-between gap-4">
                    <span className="text-gray-500 shrink-0">対象</span>
                    <span className="font-bold text-gray-800 text-right">
                      {targetCategoryLabel(selectedCase.target_category)}{selectedCase.target_name ? `：${selectedCase.target_name}` : ''}
                    </span>
                  </div>
                )}
                {(selectedCase.bearing_party || selectedCase.bearingParty) && (
                  <div className="flex justify-between gap-4">
                    <span className="text-gray-500 shrink-0">費用負担先</span>
                    <span className="font-bold text-gray-800 text-right">{toJP(selectedCase.bearing_party || selectedCase.bearingParty)}</span>
                  </div>
                )}
                {/* 種別ごとの項目・追加項目：編集中は入力欄にする（差戻し後に申請者が直せるように） */}
                {isEditing ? (
                  <>
                    {Object.entries(editData.type_details || {}).map(([key, value]) => (
                      <label key={key} className="flex justify-between items-center gap-4">
                        <span className="text-gray-500 shrink-0">{TYPE_DETAIL_LABELS[key] || key}</span>
                        <input
                          type={/Date$|^dateUsed$/.test(key) ? 'date' : (['consultationFee', 'medicineCost', 'quantity'].includes(key) ? 'number' : 'text')}
                          value={/Date$|^dateUsed$/.test(key) ? String(value ?? '').slice(0, 10) : (value ?? '')}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const next = e.target.type === 'number' && raw !== '' ? Number(raw) : raw;
                            setEditData(d => ({ ...d, type_details: { ...d.type_details, [key]: next } }));
                          }}
                          className="border border-gray-300 rounded px-2 py-1 text-sm text-gray-800 w-40 text-right"
                        />
                      </label>
                    ))}
                    {(editData.additional_fields || []).map((f, i) => (
                      <label key={f.name} className="flex justify-between items-center gap-4">
                        <span className="text-gray-500 shrink-0">{f.name}</span>
                        <input
                          type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'}
                          value={f.value ?? ''}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const next = f.type === 'number' && raw !== '' ? Number(raw) : raw;
                            setEditData(d => ({ ...d, additional_fields: d.additional_fields.map((x, j) => j === i ? { ...x, value: next } : x) }));
                          }}
                          className="border border-gray-300 rounded px-2 py-1 text-sm text-gray-800 w-40 text-right"
                        />
                      </label>
                    ))}
                  </>
                ) : (
                  <>
                    {selectedCase.type_details && Object.entries(selectedCase.type_details).map(([key, value]) => (
                      <div key={key} className={`flex justify-between gap-4 ${selectedCase.supportUpdatedFields?.includes('type_details') ? 'text-blue-600' : ''}`}>
                        <span className="text-gray-500 shrink-0">{TYPE_DETAIL_LABELS[key] || key}</span>
                        <span className="font-medium text-gray-800 text-right">{String(value)}</span>
                      </div>
                    ))}
                    {Array.isArray(selectedCase.additional_fields) && selectedCase.additional_fields.filter(f => String(f.value ?? '') !== '').map((f) => (
                      <div key={f.name} className="flex justify-between gap-4">
                        <span className="text-gray-500 shrink-0">{f.name}</span>
                        <span className="font-medium text-gray-800 text-right">{String(f.value)}</span>
                      </div>
                    ))}
                  </>
                )}
                {selectedCase.installment_requested && (
                  <div className="flex justify-between gap-4">
                    <span className="text-gray-500 shrink-0">分割希望</span>
                    <span className="font-medium text-gray-800 text-right whitespace-pre-wrap">あり{selectedCase.installment_memo ? `（${selectedCase.installment_memo}）` : ''}</span>
                  </div>
                )}
                {Array.isArray(selectedCase.attachments) && selectedCase.attachments.length > 0 && (
                  <div className="flex justify-between gap-4">
                    <span className="text-gray-500 shrink-0">添付の種類</span>
                    <span className="font-medium text-gray-800 text-right">{selectedCase.attachments.map(a => a.docType).join('、')}</span>
                  </div>
                )}
                <div className="flex justify-between items-center">
                  <span className="text-gray-500">費用種別</span>
                  {isEditing ? (
                    <select
                      value={normalizeOptionValue(expenseTypeOptions, editData.expense_type)}
                      onChange={(e) => setEditData({...editData, expense_type: e.target.value})}
                      className="border border-gray-300 rounded px-2 py-1 text-sm font-bold text-gray-800"
                    >
                      {expenseTypeOptions.map(opt => (
                        <option key={opt._id || opt.value} value={opt.value}>{toJP(opt.label)}</option>
                      ))}
                    </select>
                  ) : (
                    <span className={`font-bold ${selectedCase.supportUpdatedFields?.includes('expense_type') ? 'text-blue-600' : 'text-gray-800'}`}>
                      {toJP(selectedCase.expense_type)}
                    </span>
                  )}
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-gray-500">合計金額</span>
                  {isEditing ? (
                    <div className="flex items-center">
                      <span className="mr-1 font-bold text-gray-800">{selectedCase.currencySymbol}</span>
                      <input 
                        type="number" 
                        value={editData.total_expense || ''}
                        onChange={(e) => setEditData({...editData, total_expense: e.target.value})}
                        className="border border-gray-300 rounded px-2 py-1 text-sm font-bold text-gray-800 w-24 text-right"
                      />
                    </div>
                  ) : (
                    <span className={`font-bold ${selectedCase.supportUpdatedFields?.includes('total_expense') ? 'text-blue-600' : 'text-gray-800'}`}>
                      {selectedCase.currencySymbol}{selectedCase.displayTotal.toLocaleString()}
                    </span>
                  )}
                </div>
                {/* 郵送費など上限のある種別：実費・上限・処理金額（上限は目安。処理金額は実費のまま） */}
                {selectedCase.limit_amount != null && selectedCase.actual_amount != null && (
                  <>
                    <div className="flex justify-between items-center">
                      <span className="text-gray-500">実費</span>
                      <span className="text-gray-800">{selectedCase.currencySymbol}{Number(selectedCase.actual_amount).toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-gray-500">上限</span>
                      <span className="text-gray-800">{selectedCase.currencySymbol}{Number(selectedCase.limit_amount).toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-gray-500">処理金額</span>
                      <span className="font-bold text-gray-800">{selectedCase.currencySymbol}{Number(selectedCase.expense_amount ?? 0).toLocaleString()}</span>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* SETTLEMENT BREAKDOWN */}
            <div>
              <h4 className="text-xs font-bold text-gray-500 mb-4 tracking-wider">精算・回収の方法</h4>
              <div className="bg-[#E9ECEF] rounded-md p-4 text-sm">
                <div className="flex justify-between mb-2">
                  <span className="text-gray-600">立替者への精算</span>
                  <span className="font-bold text-gray-800">{selectedCase.currencySymbol}{selectedCase.displayTotal.toLocaleString()}</span>
                </div>
                {(() => {
                  // 方法は立替者×費用負担先から決まる（承認時に処理一覧へ同じ方法で作られる。変更は処理一覧で経理が行う）
                  const planned = plannedMethodLabels(
                    selectedCase.advancer_category || selectedCase.advancerCategory,
                    selectedCase.bearing_party || selectedCase.bearingParty
                  );
                  return (
                    <>
                      <div className="flex justify-between mb-4 pb-4 border-b border-gray-300 items-center">
                        <span className="text-gray-500">方法</span>
                        <span className="text-gray-800">{planned.settlement || toJP(selectedCase.settlement_method) || '—'}</span>
                      </div>
                      <div>
                        <div className="text-gray-500 mb-1">費用負担先からの回収方法</div>
                        <div className="text-gray-800">{planned.collection || toJP(selectedCase.collection_method) || '—'}</div>
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>

            {/* ATTACHMENTS */}
            <div>
              <h4 className="text-xs font-bold text-gray-500 mb-4 tracking-wider">添付ファイル（請求書/領収書） <span className="text-red-500">*</span></h4>
              <div className="space-y-3">
                {isEditing ? (
                  <>
                    <div className="border-2 border-dashed border-gray-300 rounded-md p-4 text-center hover:bg-gray-50 transition-colors cursor-pointer relative flex flex-col items-center justify-center">
                      <input type="file" multiple accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf" className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" onChange={handleFileUpload} />
                      <FileText className="w-6 h-6 text-gray-400 mb-2" />
                      <p className="text-sm text-gray-600">ファイルをドラッグ＆ドロップするか、クリックしてアップロード</p>
                      <p className="text-xs text-red-500 mt-1 font-medium">※ 請求書または領収書の添付は必須です</p>
                    </div>
                    {editData.receipts && editData.receipts.length > 0 && (
                      <div className="mt-3 flex flex-col gap-2">
                        {editData.receipts.map((fileName, idx) => (
                          <div key={idx} className="bg-white border border-gray-200 rounded-md px-4 py-2 flex justify-between items-center text-sm">
                            <a href={fileUrl(fileName)} target="_blank" rel="noopener noreferrer" className="flex items-center text-blue-600 hover:underline truncate mr-2" onClick={(e) => handleFileClick(e, fileUrl(fileName))}>
                              <FileText className="w-4 h-4 mr-2 flex-shrink-0" />
                              <span className="truncate">{fileName || `Receipt_${idx + 1}`}</span>
                            </a>
                            <button onClick={() => removeFile(idx)} className="text-red-500 hover:text-red-700 ml-2 font-bold p-1">X</button>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  (selectedCase.receipts || selectedCase.bill_receipt_url) && (selectedCase.receipts || selectedCase.bill_receipt_url).length > 0 ? (
                    (selectedCase.receipts || selectedCase.bill_receipt_url).map((fileName, idx) => (
                      <div key={idx} className={`bg-white border rounded-md px-4 py-3 flex justify-between items-center text-sm ${selectedCase.supportUpdatedFields?.includes('receipts') ? 'border-blue-400 shadow-[0_0_8px_rgba(59,130,246,0.3)]' : 'border-gray-200'}`}>
                        <a href={fileUrl(fileName)} target="_blank" rel="noopener noreferrer" className={`flex items-center hover:underline truncate ${selectedCase.supportUpdatedFields?.includes('receipts') ? 'text-blue-700 font-bold' : 'text-blue-600'}`} onClick={(e) => handleFileClick(e, fileUrl(fileName))}>
                          <FileText className="w-4 h-4 mr-2 flex-shrink-0" />
                          <span className="truncate">{fileName || `Receipt_${idx + 1}`}</span>
                        </a>
                      </div>
                    ))
                  ) : (
                    <div className="text-sm text-gray-500">添付ファイルはありません。</div>
                  )
                )}
              </div>
            </div>

            {/* STATUS MESSAGE & SHORT NOTE / REASON */}
            <div className="md:col-span-3 mt-4 border-t border-gray-200 pt-6">
              {isEditing && (
                <div className="mb-6 w-full md:w-2/3">
                  <h4 className="text-xs font-bold text-gray-500 mb-2 tracking-wider">短いメモを追加</h4>
                  <textarea 
                    value={editData.short_note || ''} 
                    onChange={(e) => setEditData({...editData, short_note: e.target.value})}
                    placeholder="この案件に添付するメモ・備考を入力（任意）..." 
                    className="w-full h-[80px] px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] resize-none text-gray-600"
                  ></textarea>
                </div>
              )}

              <div className="w-full">
                {(() => {
                  const allMessages = [...(selectedCase.messages || [])];
                  if (selectedCase.statusMessage && !allMessages.some(m => m.text === selectedCase.statusMessage)) {
                    allMessages.unshift({
                      text: selectedCase.statusMessage,
                      author: 'account_user',
                      date: selectedCase.updatedAt || selectedCase.createdAt
                    });
                  }
                  return (
                    <>
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <MessageSquare className="w-4 h-4 text-[#162D50]" />
                          <h4 className="text-xs font-bold text-gray-700 tracking-wider">
                            理由 / メッセージ履歴（経理部門 ↔ サポート部門）
                          </h4>
                        </div>
                        <span className="text-xs text-gray-500 font-medium bg-gray-100 px-2 py-0.5 rounded-full">
                          {allMessages.length} 件
                        </span>
                      </div>

                      <div className="border border-gray-200 rounded-xl overflow-hidden shadow-sm bg-white">
                        {/* Legend bar */}
                        <div className="flex items-center justify-between px-4 py-2 bg-gray-50 border-b border-gray-200">
                          <div className="flex items-center gap-5 text-xs font-medium text-gray-600">
                            <span className="flex items-center gap-1.5">
                              <span className="w-2.5 h-2.5 rounded-full bg-orange-400 inline-block" />
                              経理部門
                            </span>
                            <span className="flex items-center gap-1.5">
                              <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block" />
                              サポート部門
                            </span>
                            <span className="flex items-center gap-1.5">
                              <span className="w-2.5 h-2.5 rounded-full bg-[#162D50] inline-block" />
                              管理者
                            </span>
                          </div>
                        </div>

                        {/* Chat thread */}
                        <div className="h-72 overflow-y-auto p-4 space-y-3 bg-[#F9FAFB]">
                          {allMessages.length === 0 && (
                            <div className="flex flex-col items-center justify-center h-full text-gray-400 text-sm gap-1">
                              <MessageSquare className="w-8 h-8 text-gray-300 mb-1" />
                              <span>メッセージはまだありません</span>
                              <span className="text-xs text-gray-400">経理部門とサポート部門の連絡や確認事項を送信できます</span>
                            </div>
                          )}
                          {[...allMessages]
                            .sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0))
                            .map((m, i) => {
                              const authorLower = String(m.author || '').toLowerCase();
                              const isSupport = authorLower === 'support_user' || authorLower.includes('support') || authorLower === 'サポート部門';
                              const isAdmin = authorLower === 'admin' || authorLower === '管理者';
                              const isAccount = !isSupport && !isAdmin;

                              const isMe = (user.role === 'support' && isSupport) ||
                                           (user.role === 'account' && isAccount) ||
                                           (user.role === 'admin' && (isAdmin || m.author === user.username));

                              const authorLabel = isSupport 
                                ? (isMe ? 'サポート部門 (あなた)' : 'サポート部門')
                                : isAdmin 
                                  ? (isMe ? '管理者 (あなた)' : '管理者')
                                  : (isMe ? '経理部門 (あなた)' : '経理部門');

                              return (
                                <div key={i} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                                  <div className={`max-w-[75%] rounded-2xl p-3.5 shadow-sm transition-all ${
                                    isMe 
                                      ? (isSupport ? 'bg-blue-600 text-white rounded-tr-sm' : isAdmin ? 'bg-[#162D50] text-white rounded-tr-sm' : 'bg-orange-500 text-white rounded-tr-sm')
                                      : (isSupport 
                                          ? 'bg-blue-50 border border-blue-200 text-blue-950 rounded-tl-sm'
                                          : isAdmin
                                            ? 'bg-slate-100 border border-slate-300 text-slate-900 rounded-tl-sm'
                                            : 'bg-orange-50 border border-orange-200 text-orange-950 rounded-tl-sm')
                                  }`}>
                                    <div className="flex items-center justify-between gap-3 mb-1">
                                      <span className={`text-[11px] font-bold tracking-wide uppercase px-1.5 py-0.5 rounded ${
                                        isMe 
                                          ? 'bg-white/20 text-white' 
                                          : isSupport
                                            ? 'bg-blue-200/60 text-blue-800'
                                            : isAdmin
                                              ? 'bg-slate-200 text-slate-800'
                                              : 'bg-orange-200/60 text-orange-800'
                                      }`}>
                                        {authorLabel}
                                      </span>
                                    </div>
                                    <div className="text-sm whitespace-pre-wrap leading-relaxed">
                                      {m.text}
                                    </div>
                                    <div className={`text-[10px] mt-1.5 text-right ${isMe ? 'text-white/70' : 'text-gray-500'}`}>
                                      {m.date ? new Date(m.date).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          <div ref={chatEndRef} />
                        </div>

                        {/* Input area */}
                        <div className="border-t border-gray-200 p-3 bg-gray-50 flex gap-2 items-end">
                          <textarea
                            value={chatInput}
                            onChange={e => setChatInput(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                handleSendMessage();
                              }
                            }}
                            placeholder={
                              user.role === 'support' 
                                ? '経理部門へのメッセージを入力… (Shift+Enter で改行)' 
                                : user.role === 'account' 
                                  ? 'サポート部門へのメッセージを入力… (Shift+Enter で改行)' 
                                  : 'メッセージを入力… (Shift+Enter で改行)'
                            }
                            rows={1}
                            className="flex-1 resize-none min-h-[38px] max-h-[100px] px-3.5 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#162D50] bg-white text-gray-800"
                          />
                          <button
                            onClick={handleSendMessage}
                            disabled={!chatInput.trim() || isSendingMsg}
                            className="shrink-0 flex items-center gap-1.5 bg-[#162D50] hover:bg-[#0f1f3d] text-white px-4 py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed shadow-sm"
                          >
                            <Send className="w-3.5 h-3.5" />
                            {isSendingMsg ? '…' : '送信'}
                          </button>
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>

            {/* 精算・回収の処理と操作履歴（要件定義 1-17・1-21） */}
            <div className="md:col-span-3 border-t border-gray-200">
              <RecordProcessingPanel record={selectedCase} isClaim={Boolean(selectedCase._isClaim)} refreshKey={processingRefreshKey} />
            </div>
          </div>

          {/* アクション Buttons */}
          <div className="p-4 border-t border-gray-200 flex flex-wrap justify-end items-center gap-3 bg-gray-50 rounded-b-md">
            {canDo('HOLD_RECORD') && selectedCase.status === ON_HOLD && (
              <button
                onClick={(e) => runLifecycleAction(e, selectedCase, resumeRecord)}
                className="bg-amber-500 text-white px-6 py-2 rounded-md font-bold hover:bg-amber-600 shadow-sm"
              >
                保留を解除
              </button>
            )}
            {canDo('HOLD_RECORD') && ![ON_HOLD, CANCELLED].includes(selectedCase.status) && (
              <button
                onClick={(e) => runLifecycleAction(e, selectedCase, holdRecord)}
                className="text-amber-600 font-medium px-4 hover:underline"
              >
                保留
              </button>
            )}
            {canDo('REVIEW_RECORD') && ![ON_HOLD, CANCELLED].includes(selectedCase.status) && (
              <>
                {(selectedCase.status === '拒否' || selectedCase.status === 'REJECTED' || selectedCase.status === '保留中 Correction' || selectedCase.status === 'RETURNED_FOR_CORRECTION') && (
                  <button 
                    onClick={() => handleUpdateStatus('Pending')}
                    className="text-blue-600 font-medium px-4 hover:underline mr-auto"
                  >
                    申請中に戻す
                  </button>
                )}
                {/* 却下した案件は「申請中に戻す」だけ（却下・差戻し・支払承認は出さない） */}
                {!['拒否', 'REJECTED'].includes(selectedCase.status) && (<>
                <button
                  onClick={() => openActionModal('REJECTED')}
                  className="text-red-500 font-medium px-4 hover:underline"
                >
                  却下
                </button>
                <button
                  onClick={() => openActionModal('RETURNED_FOR_CORRECTION')}
                  className="border border-gray-300 bg-white text-gray-600 px-6 py-2 rounded-md font-medium hover:bg-gray-50"
                >
                  差戻し
                </button>
                <button 
                  onClick={async () => {
                    const approved = await handleUpdateStatus('APPROVED_FOR_PAYMENT');
                    if (!approved) return;
                    toast.success('支払承認を完了しました');
                    // 承認後の精算・回収は処理一覧で行う
                    if (typeof onNavigate === 'function' && canDo('VIEW_PROCESSING')) {
                      onNavigate('Processing List');
                    }
                  }}
                  className="bg-[#0A192F] text-white px-6 py-2 rounded-md font-bold hover:bg-[#162D50] shadow-sm"
                >
                  支払承認
                </button>
                </>)}
              </>
            )}
          </div>
        </div>
      )}

      {/* 却下 / 差戻し Comment Modal */}
      {actionModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" onClick={() => setActionModal(null)}>
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6" onClick={e => e.stopPropagation()}>
            <h3 className={`text-base font-bold mb-1 ${actionModal.type === 'REJECTED' ? 'text-red-600' : 'text-orange-600'}`}>
              {actionModal.type === 'REJECTED' ? '却下の確認' : '差戻しの確認'}
            </h3>
            <p className="text-sm text-gray-500 mb-4">
              {actionModal.type === 'REJECTED'
                ? `案件 ${selectedCase?.displayId} を却下します。理由を入力してください（必須）。`
                : `案件 ${selectedCase?.displayId} を差し戻します。差戻しの理由を入力してください（必須）。申請者の画面に表示されます。`}
            </p>
            <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
              コメント / 理由
            </label>
            <textarea
              autoFocus
              value={actionModal.comment}
              onChange={e => setActionModal(prev => ({ ...prev, comment: e.target.value }))}
              placeholder={actionModal.type === 'REJECTED' ? '却下の理由を入力...' : '修正が必要な内容を入力...'}
              className="w-full min-h-[100px] p-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#162D50] text-sm resize-y mb-5"
            />
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="px-5 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={submitActionModal}
                disabled={!actionModal.comment.trim()}
                className={`px-5 py-2 text-sm font-bold text-white rounded-md disabled:opacity-40 disabled:cursor-not-allowed ${actionModal.type === 'REJECTED' ? 'bg-red-500 hover:bg-red-600' : 'bg-orange-500 hover:bg-orange-600'}`}
              >
                {actionModal.type === 'REJECTED' ? '却下する' : '差し戻す'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Image Preview Modal */}
      {previewImage && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 sm:p-6" onClick={() => setPreviewImage(null)}>
          <div className="relative bg-white rounded-xl shadow-2xl w-full max-w-4xl flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 bg-gray-50/80">
              <h3 className="text-base font-semibold text-gray-800 flex items-center">
                <Image className="w-4 h-4 mr-2 text-blue-600" />
                画像プレビュー
              </h3>
              <button 
                onClick={() => setPreviewImage(null)}
                className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-200 rounded-full transition-colors focus:outline-none"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="p-4 bg-gray-100/50 flex items-center justify-center min-h-[300px]">
              {previewImage && previewImage.split('?')[0].match(/\.pdf$/i) ? (
                <iframe
                  src={previewImage}
                  title="PDFプレビュー"
                  className="w-full h-[65vh] rounded border border-gray-200 shadow-sm bg-white"
                />
              ) : (
                <img 
                  src={previewImage} 
                  alt="プレビュー" 
                  className="max-w-full max-h-[65vh] object-contain rounded border border-gray-200 shadow-sm bg-white"
                />
              )}
            </div>
            
            <div className="px-5 py-4 border-t border-gray-100 bg-white flex justify-end">
              <button 
                onClick={() => setPreviewImage(null)}
                className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
              >
                閉じる
              </button>
              <a 
                href={previewImage} 
                download
                target="_blank" 
                rel="noopener noreferrer"
                className="ml-3 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors flex items-center focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
              >
                <Download className="w-4 h-4 mr-2" />
                画像をダウンロード
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
