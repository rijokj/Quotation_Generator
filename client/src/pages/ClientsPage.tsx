import { useCallback, useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import axios from 'axios';
import { Pencil, Plus, Search, Trash2, Users, X } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { BRAND_COLORS } from '@phoenix/document-template/tokens';
import { api } from '../services/api';

interface ClientRecord {
  id: string;
  _id?: string;
  companyName: string;
  contactPerson: string;
  email: string;
  phone: string;
  address: string;
  internalNotes: string;
  version: number;
}

const clientFormSchema = z.object({
  companyName: z.string().trim().min(1, 'Company name is required'),
  contactPerson: z.string().trim().default(''),
  email: z.string().trim().email('Enter a valid email').or(z.literal('')).default(''),
  phone: z.string().trim().default(''),
  address: z.string().trim().default(''),
  internalNotes: z.string().trim().default(''),
});

type ClientFormValues = z.infer<typeof clientFormSchema>;

const EMPTY_CLIENT: ClientFormValues = {
  companyName: '',
  contactPerson: '',
  email: '',
  phone: '',
  address: '',
  internalNotes: '',
};

export function ClientsPage() {
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<ClientRecord | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ClientFormValues>({
    resolver: zodResolver(clientFormSchema),
    defaultValues: EMPTY_CLIENT,
  });

  const fetchClients = useCallback(async (query: string) => {
    setLoading(true);
    setErrorBanner(null);
    try {
      const res = await api.get<{ clients: ClientRecord[] }>('/clients', {
        params: query ? { q: query } : undefined,
      });
      setClients(res.data.clients);
    } catch {
      setErrorBanner('Unable to load clients.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchClients(search);
    }, 200);
    return () => clearTimeout(timer);
  }, [search, fetchClients]);

  const openCreate = () => {
    setEditing(null);
    reset(EMPTY_CLIENT);
    setModalOpen(true);
  };

  const openEdit = (client: ClientRecord) => {
    setEditing(client);
    reset({
      companyName: client.companyName,
      contactPerson: client.contactPerson ?? '',
      email: client.email ?? '',
      phone: client.phone ?? '',
      address: client.address ?? '',
      internalNotes: client.internalNotes ?? '',
    });
    setModalOpen(true);
  };

  const onSubmit = async (values: ClientFormValues) => {
    setErrorBanner(null);
    try {
      if (editing) {
        const targetId = editing.id ?? editing._id ?? '';
        await api.put(`/clients/${targetId}`, { ...values, version: editing.version });
      } else {
        await api.post('/clients', values);
      }
      setModalOpen(false);
      await fetchClients(search);
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? (err.response?.data as { error?: { message?: string } } | undefined)?.error?.message
        : undefined;
      setErrorBanner(msg || 'Failed to save client.');
    }
  };

  const handleDelete = async (client: ClientRecord) => {
    const targetId = client.id ?? client._id ?? '';
    if (!window.confirm(`Delete client "${client.companyName}"? Existing quotation snapshots will not be affected.`)) {
      return;
    }
    try {
      await api.delete(`/clients/${targetId}`);
      await fetchClients(search);
    } catch {
      setErrorBanner('Failed to delete client.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-5 h-5 text-[#17365D]" />
            <span>Clients Directory</span>
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Master client records. Quotations copy an isolated snapshot so proposal edits never
            mutate master clients.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-lg text-sm font-semibold text-white cursor-pointer"
          style={{ backgroundColor: BRAND_COLORS.navy }}
        >
          <Plus className="w-4 h-4" />
          <span>Add Client</span>
        </button>
      </div>

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by company, contact, email, or phone..."
          className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
        />
      </div>

      {errorBanner ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {errorBanner}
        </div>
      ) : null}

      {loading ? (
        <div className="p-6 text-sm text-slate-500">Loading clients...</div>
      ) : clients.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          No client records found. Click <strong>Add Client</strong> to create one.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {clients.map((client) => {
            const key = client.id ?? client._id ?? client.companyName;
            return (
              <div
                key={key}
                className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  <h2 className="text-sm font-bold text-slate-900">{client.companyName}</h2>
                  {client.contactPerson ? (
                    <p className="text-xs text-slate-700">Attention: {client.contactPerson}</p>
                  ) : null}
                  <p className="text-xs text-slate-500">
                    {[client.phone, client.email].filter(Boolean).join(' · ') || 'No contact info'}
                  </p>
                  {client.address ? (
                    <p className="text-xs text-slate-500">{client.address}</p>
                  ) : null}
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => openEdit(client)}
                    className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(client)}
                    className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-lg border border-red-200 text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalOpen ? (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-xl border border-slate-200">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                {editing ? 'Edit Client' : 'New Client'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit(onSubmit)} className="p-5 space-y-3" noValidate>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Company Name *
                </label>
                <input
                  type="text"
                  {...register('companyName')}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
                {errors.companyName ? (
                  <p className="text-xs text-red-600 mt-1">{errors.companyName.message}</p>
                ) : null}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Contact Person
                  </label>
                  <input
                    type="text"
                    {...register('contactPerson')}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
                  <input
                    type="tel"
                    {...register('phone')}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  {...register('email')}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
                {errors.email ? (
                  <p className="text-xs text-red-600 mt-1">{errors.email.message}</p>
                ) : null}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Address</label>
                <input
                  type="text"
                  {...register('address')}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Internal Notes
                </label>
                <textarea
                  rows={2}
                  {...register('internalNotes')}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 min-h-[44px] rounded-lg border border-slate-300 text-sm font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 min-h-[44px] rounded-lg text-sm font-semibold text-white cursor-pointer"
                  style={{ backgroundColor: BRAND_COLORS.navy }}
                >
                  {isSubmitting ? 'Saving...' : 'Save Client'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
