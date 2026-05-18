import { Suspense } from 'react';
import { RegisterForm } from './RegisterForm';
import '../login/login.css';

export default function CadastroPage() {
  return (
    <main className="login-shell">
      <section className="login-card" aria-labelledby="cadastro-title">
        <p className="eyebrow">FBR Portal</p>
        <h1 id="cadastro-title">Criar conta</h1>
        <p className="login-copy">
          Cadastre-se para acessar os modulos do portal com sessao segura.
        </p>
        <Suspense fallback={<p>Carregando formulario...</p>}>
          <RegisterForm />
        </Suspense>
      </section>
    </main>
  );
}
