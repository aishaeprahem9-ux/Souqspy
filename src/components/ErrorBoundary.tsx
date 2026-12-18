import React from 'react';
import { readSavedLanguage } from '../utils/i18n';
import { isRtlLanguage, t } from '../utils/translations';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      const lang = readSavedLanguage();
      const friendly = t(lang, 'error.boundaryDesc');
      return (
        <div
          className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6"
          dir={isRtlLanguage(lang) ? 'rtl' : 'ltr'}
        >
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-lg font-bold text-slate-900">{t(lang, 'error.boundaryTitle')}</h2>
            <p className="text-sm text-slate-600 leading-relaxed">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-slate-900 text-white text-sm font-semibold rounded-lg hover:bg-slate-800 transition-colors"
            >
              {t(lang, 'error.reloadPage')}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
