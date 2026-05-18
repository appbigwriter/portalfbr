'use client';

import Link from 'next/link';

export default function AdminPage() {
  const sections = [
    {
      title: 'Usuários e Permissões',
      description: 'Gerencie usuários, cargos e permissões de acesso',
      icon: '👥',
      link: '/admin/usuarios',
      color: 'blue'
    },
    {
      title: 'Empresas',
      description: 'Gerencie empresas e configurações corporativas',
      icon: '🏢',
      link: '/admin/empresas',
      color: 'orange'
    },
    {
      title: 'Integrações',
      description: 'Configure integrações com sistemas externos',
      icon: '🔗',
      link: '/admin/integracoes',
      color: 'purple'
    },
    {
      title: 'Configurações Gerais',
      description: 'Configure preferências do sistema e parâmetros globais',
      icon: '⚙️',
      link: '/admin/configuracoes',
      color: 'gray'
    }
  ];

  return (
    <div className="admin-page">
      <header className="admin-page__header">
        <div>
          <h1>Painel Administrativo</h1>
          <p>Gerencie configurações e usuários do sistema</p>
        </div>
      </header>

      <div className="admin-page__grid">
        {sections.map((section) => (
          <Link key={section.link} href={section.link} className={`admin-card admin-card--${section.color}`}>
            <div className="admin-card__icon">{section.icon}</div>
            <div className="admin-card__content">
              <h2>{section.title}</h2>
              <p>{section.description}</p>
            </div>
            <div className="admin-card__arrow">→</div>
          </Link>
        ))}
      </div>

      <style jsx>{`
        .admin-page {
          padding: 24px;
        }

        .admin-page__header {
          margin-bottom: 32px;
        }

        .admin-page__header h1 {
          margin: 0 0 4px;
          font-size: 28px;
          font-weight: 700;
          color: #fff;
        }

        .admin-page__header p {
          margin: 0;
          color: #94a3b8;
          font-size: 14px;
        }

        .admin-page__grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
          gap: 20px;
        }

        .admin-card {
          display: flex;
          align-items: center;
          gap: 16px;
          padding: 24px;
          background: #1e293b;
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 16px;
          text-decoration: none;
          transition: all 0.2s;
        }

        .admin-card:hover {
          transform: translateY(-2px);
          border-color: rgba(249, 115, 22, 0.3);
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3);
        }

        .admin-card__icon {
          font-size: 32px;
          opacity: 0.8;
        }

        .admin-card__content {
          flex: 1;
        }

        .admin-card__content h2 {
          margin: 0 0 4px;
          font-size: 16px;
          font-weight: 700;
          color: #fff;
        }

        .admin-card__content p {
          margin: 0;
          font-size: 13px;
          color: #94a3b8;
        }

        .admin-card__arrow {
          font-size: 20px;
          color: #f97316;
          opacity: 0;
          transform: translateX(-8px);
          transition: all 0.2s;
        }

        .admin-card:hover .admin-card__arrow {
          opacity: 1;
          transform: translateX(0);
        }

        .admin-card--blue:hover {
          border-color: rgba(59, 130, 246, 0.3);
        }

        .admin-card--blue .admin-card__arrow {
          color: #3b82f6;
        }

        .admin-card--purple:hover {
          border-color: rgba(147, 51, 234, 0.3);
        }

        .admin-card--purple .admin-card__arrow {
          color: #9333ea;
        }

        .admin-card--gray:hover {
          border-color: rgba(107, 114, 128, 0.3);
        }

        .admin-card--gray .admin-card__arrow {
          color: #6b7280;
        }
      `}</style>
    </div>
  );
}
