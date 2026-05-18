import { Suspense } from 'react';
import { ResetPasswordForm } from './ResetPasswordForm';
import '../login/login.css';

export default function ResetPasswordPage() {
  return (
    <main className="login-shell">
      <Suspense fallback={<p>Carregando formulario...</p>}>
        <ResetPasswordForm />
      </Suspense>
    </main>
  );
}
