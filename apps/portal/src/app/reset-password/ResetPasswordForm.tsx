'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { resetPasswordSchema, type ResetPasswordInput } from '@/lib/validators/auth';
import '../login/login.css';

function extractTokens(hash: string): { accessToken: string; refreshToken: string } | null {
  const params = new URLSearchParams(hash.replace(/^#\/?/, ''));
  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');

  if (!accessToken || !refreshToken) return null;
  return { accessToken, refreshToken };
}

export function ResetPasswordForm() {
  const [tokens, setTokens] = useState<{ accessToken: string; refreshToken: string } | null>(null);
  const [invalidLink, setInvalidLink] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      accessToken: '',
      refreshToken: '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  useEffect(() => {
    const extracted = extractTokens(window.location.hash);
    if (extracted) {
      setTokens(extracted);
    } else {
      setInvalidLink(true);
    }
  }, []);

  async function onSubmit(values: ResetPasswordInput) {
    setFormError(null);

    const response = await fetch('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        accessToken: tokens?.accessToken ?? values.accessToken,
        refreshToken: tokens?.refreshToken ?? values.refreshToken,
        newPassword: values.newPassword,
      }),
    });

    const data = (await response.json().catch(() => null)) as { error?: string } | null;

    if (!response.ok) {
      setFormError(data?.error ?? 'Nao foi possivel redefinir a senha.');
      return;
    }

    setSubmitted(true);
  }

  if (invalidLink) {
    return (
      <div className="login-card">
        <p className="eyebrow">FBR Portal</p>
        <h1>Link invalido</h1>
        <p className="login-copy">
          O link de redefinicao de senha esta invalido ou expirou.
          Solicite um novo link.
        </p>
        <p className="login-success">
          <Link href="/esqueci-senha">Solicitar novo link</Link>
          {' | '}
          <Link href="/login">Voltar para o login</Link>
        </p>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="login-card">
        <p className="eyebrow">FBR Portal</p>
        <h1>Senha redefinida</h1>
        <p className="login-copy">
          Sua senha foi atualizada com sucesso. Faca login para acessar o portal.
        </p>
        <p className="login-success">
          <Link href="/login">Ir para o login</Link>
        </p>
      </div>
    );
  }

  if (!tokens) {
    return (
      <div className="login-card">
        <p className="eyebrow">FBR Portal</p>
        <h1>Carregando...</h1>
        <p className="login-copy">Validando link de redefinicao...</p>
      </div>
    );
  }

  return (
    <div className="login-card">
      <p className="eyebrow">FBR Portal</p>
      <h1>Redefinir senha</h1>
      <p className="login-copy">
        Informe sua nova senha abaixo.
      </p>
      <form className="login-form" onSubmit={handleSubmit(onSubmit)}>
        <label htmlFor="newPassword">Nova senha</label>
        <input
          id="newPassword"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(errors.newPassword)}
          {...register('newPassword')}
        />
        {errors.newPassword ? <p role="alert">{errors.newPassword.message}</p> : null}

        <label htmlFor="confirmPassword">Confirmar senha</label>
        <input
          id="confirmPassword"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(errors.confirmPassword)}
          {...register('confirmPassword')}
        />
        {errors.confirmPassword ? <p role="alert">{errors.confirmPassword.message}</p> : null}

        {formError ? <p role="alert">{formError}</p> : null}

        <button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Redefinindo...' : 'Redefinir senha'}
        </button>
      </form>
    </div>
  );
}
