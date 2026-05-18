import { Suspense } from 'react';
import { ForgotPasswordForm } from './ForgotPasswordForm';
import '../login/login.css';

export default function EsqueciSenhaPage() {
  return (
    <main className="login-shell">
      <Suspense fallback={<p>Carregando formulario...</p>}>
        <ForgotPasswordForm />
      </Suspense>
    </main>
  );
}
