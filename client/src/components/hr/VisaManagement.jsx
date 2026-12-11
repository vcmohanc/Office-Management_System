import React, { useState, useEffect } from 'react';
import { Search, Filter, Download, MoreVertical, Printer } from 'lucide-react';
import { apiFetch } from '../../utils/apiFetch.js';

// 表示用の日本語ラベル（DBに保存される値はそのまま）
const VISA_STATUS_LABELS = {
  'Renewal In Progress': '更新申請中',
  'Employment Visa': '就労ビザ',
  'Work Permit': '就労許可',
  'Active': '有効',
  'Expired': '期限切れ',
  'Expiring Soon': '期限切れ間近',
};
const VISA_APP_STATUS_LABELS = {
  'Not Applied': '未申請',
  'Applied': '申請済',
  'Waiting for Visa': 'ビザ待ち',
};
const visaStatusLabel = (v) => VISA_STATUS_LABELS[v] || v;
const visaAppStatusLabel = (v) => VISA_APP_STATUS_LABELS[v] || v;

export default function VisaManagement() {
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [workPlaceFilter, setWorkPlaceFilter] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedStaff, setSelectedStaff] = useState(null);
  const [newExpiryDate, setNewExpiryDate] = useState('');
  const [newStartDate, setNewStartDate] = useState('');
  const [newVisaステータス, setNewVisaステータス] = useState('Renewal In Progress');
  const [newVisaAppステータス, setNewVisaAppステータス] = useState('Not Applied');
  const [isSubmitting, setIsSubmitting] = useState(false);
  useEffect(() => {
    fetchStaff();
  }, []);

  const fetchStaff = () => {
    setLoading(true);
    apiFetch('/api/employees')
      .then(res => res.json())
      .then(data => {
        setEmployees(data);
        setLoading(false);
      })
      .catch(err => {
        console.error('Error fetching employees:', err);
        setLoading(false);
      });
  };

  const getVisaステータス = (emp) => {
    if (emp.visaステータス === 'Renewal In Progress') return 'Renewal In Progress';
    if (!emp.visaEndDate) return 'Active'; // Default if no date provided
    
    const endDate = new Date(emp.visaEndDate);
    const today = new Date();
    const diffTime = endDate - today;
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays < 0) return 'Expired';
    if (diffDays <= 90) return 'Expiring Soon';
    return 'Active';
  };

  const handleアクションClick = (emp, actionType) => {
    if (actionType === 'アクション Required' || actionType === 'Renew' || actionType === 'Details') {
      setSelectedStaff(emp);
      setNewExpiryDate(emp.visaEndDate ? new Date(emp.visaEndDate).toISOString().split('T')[0] : '');
      setNewStartDate(emp.visaStartDate ? new Date(emp.visaStartDate).toISOString().split('T')[0] : '');
      setNewVisaステータス('Renewal In Progress');
      setNewVisaAppステータス(emp.visaAppステータス || 'Not Applied');
      setIsModalOpen(true);
    }
  };

  const handleAppステータスChange = (e) => {
    const status = e.target.value;
    setNewVisaAppステータス(status);
    
    if (status === '承認済') {
      setNewVisaステータス('Employment Visa');
    } else if (status === 'Waiting for Visa' || status === 'Applied') {
      setNewVisaステータス('Renewal In Progress');
    }
  };

  const handleUpdateVisa = async () => {
    if (!selectedStaff || !newExpiryDate) return;
    setIsSubmitting(true);
    try {
      // Create separate VisaRenewal record
      const renewalRes = await apiFetch(`/api/employees/${selectedStaff._id}/visa-renewals`, {
        method: 'POST',
        body: JSON.stringify({
          startDate: newStartDate || null,
          endDate: newExpiryDate,
          status: newVisaステータス,
          appStatus: newVisaAppステータス
        }),
      });

      if (!renewalRes.ok) {
        throw new Error('ビザ更新履歴を保存できませんでした');
      }

      // Also update the local state to reflect the new primary visa info
      setEmployees(prev => prev.map(emp => 
        emp._id === selectedStaff._id ? { 
          ...emp, 
          visaEndDate: newExpiryDate, 
          visaStartDate: newStartDate,
          visaステータス: newVisaステータス, 
          visaAppステータス: newVisaAppステータス
        } : emp
      ));
      
      setIsModalOpen(false);
      setSelectedStaff(null);
    } catch (err) {
      console.error('Failed to update visa:', err);
      alert('ビザ情報の更新に失敗しました。\n' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredEmployees = employees.filter(emp => {
    const searchString = searchQuery.toLowerCase();
    const nameStr = `${emp.romajiName || ''} ${emp.katakanaName || ''}`.toLowerCase();
    const matchesSearch = nameStr.includes(searchString) || (emp._id && emp._id.toLowerCase().includes(searchString));
    const status = getVisaステータス(emp);
    const matchesType = typeFilter === '' || emp.staffType === typeFilter;
    const matchesWorkPlace = workPlaceFilter === '' || (Array.isArray(emp.assignedWorkPlace) ? emp.assignedWorkPlace.includes(workPlaceFilter) : emp.assignedWorkPlace === workPlaceFilter);

    return matchesSearch && matchesType && matchesWorkPlace && (status === 'Expired' || status === 'Expiring Soon') && emp.visaAppステータス !== '承認済';
  });

  // Calculate Metrics
  const activeVisas = employees.filter(e => getVisaステータス(e) === 'Active').length;
  const expiringSoon = employees.filter(e => getVisaステータス(e) === 'Expiring Soon').length;
  const expired = employees.filter(e => getVisaステータス(e) === 'Expired').length;
  const pendingRenewals = employees.filter(e => getVisaステータス(e) === 'Renewal In Progress').length;

  const handlePrint = () => {
    const rows = filteredEmployees.map((emp, idx) => {
      const status = getVisaステータス(emp);
      const statusColor =
        status === 'Expired' ? '#dc2626' :
        status === 'Expiring Soon' ? '#d97706' :
        status === 'Renewal In Progress' ? '#2563eb' : '#16a34a';
      let jpStatus = '有効';
      if (status === 'Expired') jpStatus = '期限切れ';
      else if (status === 'Expiring Soon') jpStatus = '期限切れ間近';
      else if (status === 'Renewal In Progress') jpStatus = '更新申請中';

      let jpAppStatus = '未申請';
      if (emp.visaAppステータス === 'Applied') jpAppStatus = '申請済';
      else if (emp.visaAppステータス === 'Waiting for Visa') jpAppStatus = 'ビザ待ち';
      else if (emp.visaAppステータス === '承認済') jpAppStatus = '承認済';
      else if (emp.visaAppステータス === '拒否') jpAppStatus = '拒否';

      const expiry = emp.visaEndDate
        ? new Date(emp.visaEndDate).toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' })
        : '未設定';
      return `
        <tr>
          <td style="text-align:center;color:#64748b;width:36px">${idx + 1}</td>
          <td>#${(emp._id?.slice(-6) || '').toUpperCase()}</td>
          <td>${emp.romajiName || '未設定'}</td>
          <td>${emp.staffType || '未設定'}</td>
          <td>${Array.isArray(emp.assignedWorkPlace) ? emp.assignedWorkPlace.join(', ') : (emp.assignedWorkPlace || '未設定')}</td>
          <td>${emp.nationality || '未設定'}</td>
          <td>${visaStatusLabel(emp.visaStatus) || '就労ビザ'}</td>
          <td>${expiry}</td>
          <td>${jpAppStatus}</td>
          <td><span style="color:${statusColor};font-weight:700">${jpStatus}</span></td>
        </tr>`;
    }).join('');

    const html = `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8"/>
  <title>ビザ管理レポート</title>
  <style>
    body { font-family: Arial, sans-serif; margin: 32px; color: #1e293b; }
    h1 { font-size: 20px; margin: 0 0 4px; color: #162d50; }
    p.sub { font-size: 12px; color: #64748b; margin: 0 0 20px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    thead tr { background: #162d50; color: #fff; }
    th { padding: 8px 10px; text-align: left; font-weight: 600; }
    td { padding: 7px 10px; border-bottom: 1px solid #e2e8f0; }
    tr:nth-child(even) td { background: #f8fafc; }
    @media print { body { margin: 16px; } }
  </style>
</head>
<body>
  <div style="display:flex; align-items:center; border-bottom:2px solid #162d50; padding-bottom:10px; margin-bottom:20px;">
    <img src="${window.location.origin}/vegeicon.png" alt="ロゴ" style="height:40px; margin-right:15px;" />
    <h1 style="margin:0; border:none; font-size:24px; color:#162d50;">ビザ管理レポート</h1>
  </div>
  <p class="sub">出力日: ${new Date().toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' })}</p>
  <table>
    <thead>
      <tr>
        <th style="text-align:center;width:36px">番号</th>
        <th>スタッフID</th>
        <th>氏名</th>
        <th>従業員タイプ</th>
        <th>配属先</th>
        <th>国籍</th>
        <th>ビザ種別</th>
        <th>有効期限</th>
        <th>申請状況</th>
        <th>ステータス</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:fixed;width:0;height:0;border:0;opacity:0;';
    document.body.appendChild(iframe);
    iframe.contentDocument.open();
    iframe.contentDocument.write(html);
    iframe.contentDocument.close();
    setTimeout(() => {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
      setTimeout(() => document.body.removeChild(iframe), 1000);
    }, 400);
  };

  const handleExportCSV = () => {
    try {
      setIsSubmitting(true);
      const headers = ["番号", "スタッフID", "氏名", "従業員タイプ", "配属先", "国籍", "ビザ種別", "有効期限", "申請状況", "ステータス"];
      const rows = filteredEmployees.map((employee, idx) => {
        const status = getVisaステータス(employee);
        return [
          idx + 1,
          `"#${employee._id?.slice(-6).toUpperCase() || ''}"`,
          `"${employee.romajiName || '—'}"`,
          `"${employee.staffType || '—'}"`,
          `"${Array.isArray(employee.assignedWorkPlace) ? employee.assignedWorkPlace.join(', ') : (employee.assignedWorkPlace || '—')}"`,
          `"${employee.nationality || '—'}"`,
          `"${visaStatusLabel(employee.visaStatus || 'Employment Visa')}"`,
          employee.visaEndDate ? new Date(employee.visaEndDate).toLocaleDateString('ja-JP', { month: 'short', day: 'numeric', year: 'numeric' }) : '—',
          `"${visaAppStatusLabel(employee.visaAppStatus || 'Not Applied')}"`,
          `"${visaStatusLabel(status)}"`
        ];
      });

      const csvContent = "\uFEFF" + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `ビザ管理レポート_${new Date().toISOString().split('T')[0]}.csv`;
      link.click();
    } catch (err) {
      console.error('Error generating CSV:', err);
      alert('CSVのエクスポートに失敗しました。\n' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full pb-10">
      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
        <div className="bg-white border border-gray-200 rounded-lg p-5 shadow-sm">
          <p className="text-xs font-bold text-gray-500 mb-2 uppercase tracking-wider">要注意</p>
          <p className="text-3xl font-bold text-[#162D50]">{loading ? '...' : filteredEmployees.length}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-5 shadow-sm">
          <p className="text-xs font-bold text-gray-500 mb-2 uppercase tracking-wider">期限切れ間近（90日以内）</p>
          <p className="text-3xl font-bold text-blue-500">{loading ? '...' : expiringSoon}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-5 shadow-sm">
          <p className="text-xs font-bold text-gray-500 mb-2 uppercase tracking-wider">期限切れ／要対応</p>
          <p className="text-3xl font-bold text-red-500">{loading ? '...' : expired}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-5 shadow-sm">
          <p className="text-xs font-bold text-gray-500 mb-2 uppercase tracking-wider">更新申請中</p>
          <p className="text-3xl font-bold text-yellow-500">{loading ? '...' : pendingRenewals}</p>
        </div>
      </div>

      {/* Controls */}
      <div className="bg-[#F8F9FA] p-3 border border-gray-200 rounded-t-md flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
        <div className="flex flex-wrap gap-3 flex-1">
          <div className="relative w-full md:w-80">
            <Search className="w-5 h-5 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
            <input 
              type="text" 
              placeholder="スタッフ名またはIDで検索..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-[#162D50] bg-white"
            />
          </div>
          <select 
            value={typeFilter} 
            onChange={(e) => setTypeFilter(e.target.value)}
            className="py-2 px-3 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-[#162D50] bg-white text-gray-600"
          >
            <option value="">全ての従業員タイプ</option>
            {[...new Set(employees.map(e => e.staffType).filter(Boolean))].map(type => (
              <option key={type} value={type}>{type}</option>
            ))}
          </select>
          <select 
            value={workPlaceFilter} 
            onChange={(e) => setWorkPlaceFilter(e.target.value)}
            className="py-2 px-3 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-[#162D50] bg-white text-gray-600"
          >
            <option value="">全ての配属先</option>
            {[...new Set(employees.flatMap(e => e.assignedWorkPlace).filter(Boolean))].map(wp => (
              <option key={wp} value={wp}>{wp}</option>
            ))}
          </select>
        </div>
        <div className="flex space-x-3 w-full md:w-auto justify-end">
          <button 
            onClick={handlePrint}
            className="flex items-center justify-center bg-white border border-gray-300 text-gray-700 px-4 py-2 rounded-md text-sm font-medium hover:bg-gray-50 transition-colors shadow-sm"
          >
            <Printer className="w-4 h-4 mr-2" />
            印刷
          </button>
          <button 
            onClick={handleExportCSV}
            disabled={isSubmitting}
            className="flex items-center justify-center bg-white border border-gray-300 text-gray-700 px-4 py-2 rounded-md text-sm font-medium hover:bg-gray-50 transition-colors shadow-sm disabled:opacity-50"
          >
            <Download className="w-4 h-4 mr-2" />
            {isSubmitting ? '処理中...' : 'エクスポート'}
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border-x border-b border-gray-200 rounded-b-md overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-max">
            <thead>
              <tr className="bg-white border-b border-gray-200 text-xs font-bold text-gray-500 uppercase tracking-wider">
                <th className="py-4 px-4 text-center w-10">番号</th>
                <th className="py-4 px-6">スタッフID</th>
                <th className="py-4 px-6">氏名</th>
                <th className="py-4 px-6">従業員タイプ</th>
                <th className="py-4 px-6">配属先</th>
                <th className="py-4 px-6">国籍</th>
                <th className="py-4 px-6">ビザ種別</th>
                <th className="py-4 px-6">有効期限</th>
                <th className="py-4 px-6">申請状況</th>
                <th className="py-4 px-6">ステータス</th>
                <th className="py-4 px-6 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="text-sm">
              {loading ? (
                <tr>
                  <td colSpan="9" className="py-8 px-6 text-center text-gray-500">ビザデータを読み込み中...</td>
                </tr>
              ) : filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan="11" className="py-8 px-6 text-center text-gray-500">検索条件に一致するスタッフが見つかりません。</td>
                </tr>
              ) : (
                filteredEmployees.map((employee, idx) => {
                  const status = getVisaステータス(employee);
                  let statusBadge = null;
                  let actionButton = null;

                  if (status === 'Active') {
                    statusBadge = <span className="bg-green-50 text-green-600 border border-green-200 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider">有効</span>;
                    actionButton = <button onClick={() => handleアクションClick(employee, 'View')} className="text-[#162D50] font-bold hover:underline text-sm">表示</button>;
                  } else if (status === 'Expiring Soon') {
                    statusBadge = <span className="bg-blue-50 text-blue-600 border border-blue-200 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider">期限切れ間近</span>;
                    actionButton = <button onClick={() => handleアクションClick(employee, 'Renew')} className="bg-[#162D50] text-white px-4 py-1.5 rounded text-xs font-bold hover:bg-[#0f1f38] transition-colors shadow-sm">更新する</button>;
                  } else if (status === 'Expired') {
                    statusBadge = <span className="bg-red-50 text-red-600 border border-red-200 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider">期限切れ</span>;
                    actionButton = <button onClick={() => handleアクションClick(employee, 'アクション Required')} className="bg-red-600 text-white px-3 py-1.5 rounded text-xs font-bold hover:bg-red-700 transition-colors shadow-sm whitespace-nowrap">要対応</button>;
                  } else {
                    statusBadge = <span className="bg-yellow-50 text-yellow-600 border border-yellow-200 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider">更新申請中</span>;
                    actionButton = <button onClick={() => handleアクションClick(employee, 'Details')} className="text-[#162D50] font-bold hover:underline text-sm">詳細</button>;
                  }

                  return (
                    <tr key={employee._id} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                      <td className="py-4 px-4 text-center text-gray-400 text-sm">{idx + 1}</td>
                      <td className="py-4 px-6 text-gray-800 font-medium">#{employee._id?.slice(-6).toUpperCase()}</td>
                      <td className="py-4 px-6 font-bold text-[#162D50]">{employee.romajiName || '—'}</td>
                      <td className="py-4 px-6 text-gray-600">{employee.staffType || '—'}</td>
                      <td className="py-4 px-6 text-gray-600">{Array.isArray(employee.assignedWorkPlace) ? employee.assignedWorkPlace.join(', ') : (employee.assignedWorkPlace || '—')}</td>
                      <td className="py-4 px-6 text-gray-600">{employee.nationality || '—'}</td>
                      <td className="py-4 px-6 text-gray-600">{visaStatusLabel(employee.visaステータス || 'Employment Visa')}</td>
                      <td className="py-4 px-6 text-gray-600">
                        {employee.visaEndDate ? new Date(employee.visaEndDate).toLocaleDateString('ja-JP', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}
                      </td>
                      <td className="py-4 px-6">
                        <span className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                          employee.visaAppステータス === 'Applied' ? 'bg-indigo-50 text-indigo-600 border border-indigo-200' :
                          employee.visaAppステータス === 'Waiting for Visa' ? 'bg-yellow-50 text-yellow-600 border border-yellow-200' :
                          employee.visaAppステータス === '承認済' ? 'bg-green-50 text-green-600 border border-green-200' :
                          employee.visaAppステータス === '拒否' ? 'bg-red-50 text-red-600 border border-red-200' :
                          'bg-gray-50 text-gray-500 border border-gray-200'
                        }`}>
                          {visaAppStatusLabel(employee.visaAppステータス || 'Not Applied')}
                        </span>
                      </td>
                      <td className="py-4 px-6">
                        {statusBadge}
                      </td>
                      <td className="py-4 px-6 text-right">
                        <div className="flex items-center justify-end space-x-3">
                          {actionButton}
                          <button className="text-gray-400 hover:text-gray-600"><MoreVertical className="w-5 h-5" /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        
        {/* Record count */}
        <div className="p-4 border-t border-gray-200 bg-white text-sm text-gray-500">
          {filteredEmployees.length}件表示中（全{employees.length}件）
        </div>
      </div>

      {/* Visa Update Modal */}
      {isModalOpen && selectedStaff && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full overflow-hidden flex flex-col">
            <div className="p-6 border-b border-gray-100 bg-[#F8F9FA] flex justify-between items-center">
              <div>
                <h3 className="text-xl font-bold text-[#162D50]">ビザステータス更新</h3>
                <p className="text-sm text-gray-500 mt-1">{selectedStaff.romajiName} さんの情報</p>
              </div>
            </div>
            <div className="p-6 flex-1 overflow-y-auto">
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">現在の有効期限</label>
                  <div className="w-full p-3 border border-gray-200 rounded-lg bg-gray-50 text-gray-600 font-medium cursor-not-allowed">
                    {selectedStaff.visaEndDate ? new Date(selectedStaff.visaEndDate).toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' }) : '未設定'}
                  </div>
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-1">新しい開始日</label>
                    <input 
                      type="date" 
                      value={newStartDate}
                      onChange={(e) => setNewStartDate(e.target.value)}
                      className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#162D50] focus:border-[#162D50] outline-none transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-1">新しい有効期限 <span className="text-red-500">*</span></label>
                    <input 
                      type="date" 
                      value={newExpiryDate}
                      onChange={(e) => setNewExpiryDate(e.target.value)}
                      className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#162D50] focus:border-[#162D50] outline-none transition-all"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">新しいステータス</label>
                  <select
                    value={newVisaステータス}
                    onChange={(e) => setNewVisaステータス(e.target.value)}
                    className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#162D50] focus:border-[#162D50] outline-none transition-all"
                  >
                    <option value="Renewal In Progress">更新申請中</option>
                    <option value="Employment Visa">有効（就労ビザ）</option>
                    <option value="Work Permit">有効（就労許可）</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">申請ステータス</label>
                  <select
                    value={newVisaAppステータス}
                    onChange={handleAppステータスChange}
                    className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#162D50] focus:border-[#162D50] outline-none transition-all"
                  >
                    <option value="Not Applied">未申請</option>
                    <option value="Applied">申請済</option>
                    <option value="Waiting for Visa">ビザ待ち</option>
                    <option value="承認済">承認済</option>
                    <option value="拒否">拒否</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="p-6 border-t border-gray-100 bg-gray-50 flex justify-end space-x-3">
              <button 
                onClick={() => setIsModalOpen(false)}
                className="px-6 py-2.5 rounded-lg font-bold text-gray-700 hover:bg-gray-200 transition-colors"
                disabled={isSubmitting}
              >
                キャンセル
              </button>
              <button 
                onClick={handleUpdateVisa}
                disabled={isSubmitting || !newExpiryDate}
                className={`px-6 py-2.5 rounded-lg font-bold text-white transition-all shadow-sm ${
                  isSubmitting || !newExpiryDate ? 'bg-gray-400 cursor-not-allowed' : 'bg-[#162D50] hover:bg-[#0f1f38]'
                }`}
              >
                {isSubmitting ? '保存中...' : '変更を保存'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
