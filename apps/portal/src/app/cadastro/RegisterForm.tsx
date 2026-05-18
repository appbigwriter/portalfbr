'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { registerSchema, type RegisterInput } from '@/lib/validators/auth';
import '../login/login.css';

export function RegisterForm() {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      email: '',
      password: '',
      confirmPassword: '',
    },
  });

  async function onSubmit(values: RegisterInput) {
    setFormError(null);
    const response = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(values),
    });

    if (!response.ok) {
      const data = (await response.json().catch(() => null)) as { error?: string } | null;
      setFormError(data?.error ?? 'Erro ao criar conta.');
      return;
    }

    router.push('/login?registered=true');
  }

  return (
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

      <label htmlFor="password">Senha</label>
      <input
        id="password"
        type="password"
        autoComplete="new-password"
        aria-invalid={Boolean(errors.password)}
        {...register('password')}
      />
      {errors.password ? <p role="alert">{errors.password.message}</p> : null}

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
        {isSubmitting ? 'Criando conta...' : 'Criar conta'}
      </button>

      <Link href="/login" className="login-forgot-link">
        Voltar para o login
      </Link>
    </form>
  );
}
