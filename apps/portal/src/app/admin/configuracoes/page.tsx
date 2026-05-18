'use client';

export default function AdminConfiguracoesPage() {
  return (
    <div className="admin-page">
      <header className="admin-page__header">
        <div>
          <h1>Configurações Gerais</h1>
          <p>Configure preferências do sistema e parâmetros globais</p>
        </div>
      </header>

      <div className="admin-page__placeholder">
        <div className="admin-page__placeholder-icon">⚙️</div>
        <h2>Em desenvolvimento</h2>
        <p>O módulo de configurações gerais estará disponível em breve.</p>
      </div>

      <style jsx>{`
        .admin-page {
          padding: 24px;
        }

        .admin-page__header h1 {
          margin: 0 0 4px;
          font-size: 24px;
          color: #fff;
        }

        .admin-page__header p {
          margin: 0;
          color: #94a3b8;
        }

        .admin-page__placeholder {
          text-align: center;
          padding: 80px 20px;
          background: #1e293b;
          border: 1px dashed rgba(255, 255, 255, 0.1);
          border-radius: 16px;
        }

        .admin-page__placeholder-icon {
          font-size: 64px;
          margin-bottom: 16px;
        }

        .admin-page__placeholder h2 {
          margin: 0 0 8px;
          font-size: 20px;
          color: #fff;
        }

        .admin-page__placeholder p {
          margin: 0;
          color: #94a3b8;
        }
      `}</style>
    </div>
  );
}
