import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Keep console clean and avoid exposing internal stack details to students.
  }

  private handleReload = () => {
    this.setState({ hasError: false });
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isRussian = typeof document !== 'undefined' && document.documentElement.lang === 'ru';

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F7F9] px-4 py-12">
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-[#E2E6EC] bg-white p-7 text-center">
          <h1 className="font-editorial text-2xl font-semibold text-[#141923]">
            {isRussian ? 'Не удалось отобразить экран' : 'Ecranul nu a putut fi afișat'}
          </h1>
          <p className="text-sm leading-relaxed text-[#526071]">
            {isRussian
              ? 'Произошла непредвиденная ошибка. Попробуйте обновить страницу — сохранённые данные останутся на месте.'
              : 'A apărut o eroare neașteptată. Reîncarcă pagina — datele salvate rămân în siguranță.'}
          </p>
          <button
            type="button"
            onClick={this.handleReload}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#1E4E68] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#173E53]"
          >
            {isRussian ? 'Обновить страницу' : 'Reîncarcă pagina'}
          </button>
        </div>
      </div>
    );
  }
}
