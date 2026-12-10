import { useState } from 'react';
import toast from 'react-hot-toast';

function PromptBody({ message, placeholder, confirmLabel, required, onDone }) {
  const [value, setValue] = useState('');
  const empty = required && !value.trim();
  return (
    <div className="flex flex-col gap-3 min-w-[280px] max-w-sm">
      <p className="text-sm font-medium text-gray-800">{message}</p>
      <textarea
        autoFocus
        value={value}
        onChange={e => setValue(e.target.value)}
        placeholder={placeholder}
        maxLength={2000}
        className="w-full min-h-[80px] p-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#162D50] resize-y"
      />
      {required && <p className="text-xs text-gray-500">入力は必須です</p>}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          className="px-4 py-1.5 text-sm font-medium text-gray-600 bg-gray-100 rounded-md hover:bg-gray-200 transition-colors"
          onClick={() => onDone(null)}
        >
          キャンセル
        </button>
        <button
          type="button"
          disabled={empty}
          className="px-4 py-1.5 text-sm font-medium text-white bg-[#162D50] rounded-md hover:bg-[#0f1f38] transition-colors shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
          onClick={() => onDone(value.trim())}
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}

/**
 * 理由などを入力してもらう確認ダイアログ。キャンセルなら null を返す。
 * @param {string} message
 * @param {{ placeholder?: string, confirmLabel?: string, required?: boolean }} [options]
 * @returns {Promise<string|null>}
 */
export const toastPrompt = (message, { placeholder = '', confirmLabel = 'OK', required = true } = {}) =>
  new Promise((resolve) => {
    toast(
      (t) => (
        <PromptBody
          message={message}
          placeholder={placeholder}
          confirmLabel={confirmLabel}
          required={required}
          onDone={(result) => {
            toast.dismiss(t.id);
            resolve(result);
          }}
        />
      ),
      { duration: Infinity, position: 'top-center' }
    );
  });
