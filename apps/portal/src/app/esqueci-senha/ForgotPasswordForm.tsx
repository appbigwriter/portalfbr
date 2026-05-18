'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { forgotPasswordSchema, type ForgotPasswordInput } from '@/lib/validators/auth';
import '../login/login.css';

export function ForgotPasswordForm() {
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  async function onSubmit(values: ForgotPasswordInput) {
    setFormError(null);
    const response = await fetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(values),
    });

    if (!response.ok) {
      setFormError('Nao foi possivel enviar o e-mail. Tente novamente.');
      return;
    }

    setSubmitted(true);
  }

  if (submitted) {
    return (
      <div className="login-card">
        <p className="eyebrow">FBR Portal</p>
        <h1>E-mail enviado</h1>
        <p className="login-copy">
          Se o e-mail estiver cadastrado, voce recebera um link para redefinir sua senha.
          Verifique sua caixa de entrada e a pasta de spam.
        </p>
        <p className="login-success">
          <Link href="/login">Voltar para o login</Link>
        </p>
      </div>
    );
  }

  return (
    <div className="login-card">
      <p className="eyebrow">FBR Portal</p>
      <h1>Esqueci minha senha</h1>
      <p className="login-copy">
        Informe o e-mail associado a sua conta. Enviaremos um link para redefinir sua senha.
      </p>
      <form className="login-form" onSubmit={handleSubmit(onSubmit)}>
        <label htmlFor="email">E-mail</label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          aria-invalid={Boolean(errors.email)}
          {...register('email')}
        />
        {errors.email ? <p role="alert">{errors.email.message}</p> : null}

        {formError ? <p role="alert">{formError}</p> : null}

        <button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Enviando...' : 'Enviar link de redefinicao'}
        </button>

        <Link href="/login" className="login-forgot-link">
          Voltar para o login
        </Link>
      </form>
    </div>
  );
}
