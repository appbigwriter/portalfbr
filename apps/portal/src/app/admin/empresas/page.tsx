'use client';

import { useState, useEffect } from 'react';

interface Company {
  id: string;
  nome: string;
  logo?: string;
  created_at: string;
}

export default function AdminCompaniesPage() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingCompany, setEditingCompany] = useState<Company | null>(null);
  const [formData, setFormData] = useState({ nome: '' });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchCompanies();
  }, []);

  async function fetchCompanies() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/companies');
      if (!response.ok) {
        throw new Error('Falha ao carregar empresas');
      }
      const data = await response.json() as { companies: Company[] };
      setCompanies(data.companies);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar empresas');
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    const url = editingCompany ? `/api/companies/${editingCompany.id}` : '/api/companies';
    const method = editingCompany ? 'PUT' : 'POST';

    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });

      if (res.ok) {
        setShowModal(false);
        setEditingCompany(null);
        setFormData({ nome: '' });
        fetchCompanies();
      } else {
        setError('Falha ao salvar empresa');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar empresa');
    }
  }

  async function handleDelete(companyId: string) {
    if (!confirm('Tem certeza que deseja excluir esta empresa?')) return;

    try {
      const res = await fetch(`/api/companies/${companyId}`, { method: 'DELETE' });
      if (res.ok) {
        fetchCompanies();
      } else {
        setError('Falha ao excluir empresa');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir empresa');
    }
  }

  function openEdit(company: Company) {
    setEditingCompany(company);
    setFormData({ nome: company.nome });
    setShowModal(true);
  }

  if (loading) {
    return <div className="admin-loading">Carregando...</div>;
  }

  return (
    <div className="admin-companies">
      <header className="admin-companies__header">
        <div>
          <h1>Gestão de Empresas</h1>
          <p>Gerencie empresas cadastradas no sistema</p>
        </div>
        <button className="btn-primary" onClick={() => { setEditingCompany(null); setFormData({ nome: '' }); setShowModal(true); }}>
          + Nova Empresa
        </button>
      </header>

      {error && (
        <div className="alert alert--error">
          {error}
          <button onClick={() => setError(null)}>✕</button>
        </div>
      )}

      <div className="admin-companies__list">
        {companies.length === 0 ? (
          <div className="admin-companies__empty">
            <p>Nenhuma empresa cadastrada</p>
            <button className="btn-primary" onClick={() => setShowModal(true)}>
              Criar primeira empresa
            </button>
          </div>
        ) : (
          companies.map(company => (
            <div key={company.id} className="company-card">
              <div className="company-card__content">
                <div className="company-card__icon">🏢</div>
                <div className="company-card__info">
                  <h3>{company.nome}</h3>
                  <p>Criada em {new Date(company.created_at).toLocaleDateString('pt-BR')}</p>
                </div>
              </div>
              <div className="company-card__actions">
                <button className="btn-icon" onClick={() => openEdit(company)} title="Editar">✏️</button>
                <button className="btn-icon danger" onClick={() => handleDelete(company.id)} title="Excluir">🗑️</button>
              </div>
            </div>
          ))
        )}
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <h2>{editingCompany ? 'Editar Empresa' : 'Nova Empresa'}</h2>
            <form onSubmit={handleSubmit}>
              <div className="form-group">
                <label>Nome da Empresa</label>
                <input 
                  type="text" 
                  value={formData.nome} 
                  onChange={e => setFormData({ nome: e.target.value })} 
                  required 
                  placeholder="Ex: Empresa ABC Ltda"
                />
              </div>
              <div className="modal-actions">
                <button type="button" className="btn-secondary" onClick={() => setShowModal(false)}>Cancelar</button>
                <button type="submit" className="btn-primary">{editingCompany ? 'Salvar' : 'Criar'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <style jsx>{`
        .admin-companies {
          padding: 24px;
        }

        .admin-companies__header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 24px;
        }

        .admin-companies__header h1 {
          margin: 0 0 4px;
          font-size: 24px;
          color: #fff;
        }

        .admin-companies__header p {
          margin: 0;
          color: #94a3b8;
        }

        .btn-primary {
          background: #f97316;
          color: white;
          border: none;
          padding: 10px 20px;
          border-radius: 8px;
          font-weight: 600;
          cursor: pointer;
        }

        .btn-primary:hover {
          background: #ea580c;
        }

        .btn-secondary {
          background: transparent;
          color: #fff;
          border: 1px solid #334155;
          padding: 10px 20px;
          border-radius: 8px;
          cursor: pointer;
        }

        .btn-icon {
          background: none;
          border: none;
          cursor: pointer;
          padding: 8px;
          font-size: 16px;
          border-radius: 8px;
        }

        .btn-icon:hover {
          background: rgba(255, 255, 255, 0.05);
        }

        .btn-icon.danger:hover {
          background: rgba(239, 68, 68, 0.1);
        }

        .admin-companies__list {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        .company-card {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 20px;
          background: #1e293b;
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 12px;
        }

        .company-card__content {
          display: flex;
          align-items: center;
          gap: 16px;
        }

        .company-card__icon {
          font-size: 32px;
        }

        .company-card__info h3 {
          margin: 0 0 4px;
          font-size: 16px;
          color: #fff;
        }

        .company-card__info p {
          margin: 0;
          font-size: 13px;
          color: #94a3b8;
        }

        .company-card__actions {
          display: flex;
          gap: 8px;
        }

        .admin-companies__empty {
          text-align: center;
          padding: 60px 20px;
          background: #1e293b;
          border: 1px dashed rgba(255, 255, 255, 0.1);
          border-radius: 12px;
        }

        .admin-companies__empty p {
          margin: 0 0 16px;
          color: #94a3b8;
        }

        .modal-overlay {
          position: fixed;
          inset: 0;
          background: rgba(0, 0, 0, 0.7);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 1000;
        }

        .modal {
          background: #1e293b;
          border-radius: 16px;
          padding: 24px;
          width: 100%;
          max-width: 480px;
        }

        .modal h2 {
          margin: 0 0 20px;
          color: #fff;
        }

        .form-group {
          margin-bottom: 16px;
        }

        .form-group label {
          display: block;
          margin-bottom: 6px;
          font-size: 14px;
          color: #94a3b8;
        }

        .form-group input[type="text"] {
          width: 100%;
          padding: 10px 12px;
          border: 1px solid #334155;
          border-radius: 8px;
          background: #0f172a;
          color: #fff;
          font-size: 14px;
        }

        .form-group input[type="text"]:focus {
          outline: none;
          border-color: #f97316;
        }

        .modal-actions {
          display: flex;
          justify-content: flex-end;
          gap: 12px;
          margin-top: 24px;
        }

        .alert {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 12px 16px;
          border-radius: 8px;
          margin-bottom: 20px;
        }

        .alert--error {
          background: rgba(239, 68, 68, 0.1);
          border: 1px solid rgba(239, 68, 68, 0.2);
          color: #fca5a5;
        }

        .alert button {
          background: none;
          border: none;
          color: inherit;
          cursor: pointer;
          font-size: 18px;
        }
      `}</style>
    </div>
  );
}
