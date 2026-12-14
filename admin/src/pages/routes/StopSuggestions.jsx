import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, MapPin, MapPinPlus, X } from 'lucide-react';
import { getStopSuggestions, approveStopSuggestion, rejectStopSuggestion } from '../../api/routes.js';
import usePageHeader from '../../hooks/usePageHeader.js';
import PageHeader from '../../components/ui/PageHeader.jsx';
import Card from '../../components/ui/Card.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { Input, Label } from '../../components/ui/Input.jsx';
import Tabs from '../../components/ui/Tabs.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { PageLoader } from '../../components/ui/Spinner.jsx';

const fmtDate = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const mapLink = (s) => `https://www.openstreetmap.org/?mlat=${s.lat}&mlon=${s.lng}#map=17/${s.lat}/${s.lng}`;

/** Stops personnel suggested for their area: approve (it joins the area's list at once) or reject. */
export default function StopSuggestions() {
  usePageHeader({ breadcrumb: ['AwaBus', 'Areas', 'Stop suggestions'] });
  const queryClient = useQueryClient();
  const [status, setStatus] = useState('Pending');
  const [page, setPage] = useState(1);
  const [approving, setApproving] = useState(null); // suggestion being approved, with editable name
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState('');

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['stop-suggestions', status, page],
    queryFn: () => getStopSuggestions({ status, page }),
    placeholderData: (prev) => prev,
  });
  const done = () => {
    queryClient.invalidateQueries({ queryKey: ['stop-suggestions'] });
    queryClient.invalidateQueries({ queryKey: ['routes'] });
    setApproving(null);
    setRejecting(null);
    setReason('');
  };
  const approve = useMutation({ mutationFn: () => approveStopSuggestion(approving._id, { name: approving.name }), onSuccess: done });
  const reject = useMutation({ mutationFn: () => rejectStopSuggestion(rejecting._id, reason), onSuccess: done });

  const items = data?.data || [];
  const meta = data?.meta;

  return (
    <div>
      <PageHeader
        title="Stop suggestions"
        subtitle="Stops your personnel could not find in their area and suggested. An approved stop joins the area's list straight away, with the generic ring until you record its name."
      />

      <Tabs
        className="mb-4"
        tabs={[
          { value: 'Pending', label: `Waiting${data?.pending ? ` (${data.pending})` : ''}` },
          { value: 'Approved', label: 'Approved' },
          { value: 'Rejected', label: 'Rejected' },
        ]}
        active={status}
        onChange={(v) => {
          setStatus(v);
          setPage(1);
        }}
      />

      <Card>
        {isLoading ? (
          <PageLoader />
        ) : isError ? (
          <div className="px-6 py-10 text-center" role="alert">
            <p className="text-sm font-semibold text-red-600">Couldn&apos;t load the suggestions.</p>
            <p className="mt-1 text-sm text-slate-500">{error?.message}</p>
            <Button className="mt-3" variant="outline" size="sm" onClick={() => refetch()}>
              Try again
            </Button>
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={MapPinPlus}
            title={status === 'Pending' ? 'Nothing waiting' : `No ${status.toLowerCase()} suggestions`}
            description={status === 'Pending' ? 'When personnel suggest a stop, it shows up here for you to approve or reject.' : ''}
          />
        ) : (
          <>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((s) => (
                <li key={s._id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-500/10">
                      <MapPin className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white">{s.name}</p>
                      <p className="text-sm text-slate-500 dark:text-slate-400">
                        {s.route?.name || 'Area removed'}
                        {s.suggestedByName ? ` · suggested by ${s.suggestedByName}` : ''} · {fmtDate(s.createdAt)}
                      </p>
                      <a href={mapLink(s)} target="_blank" rel="noreferrer" className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-400">
                        {s.lat.toFixed(5)}, {s.lng.toFixed(5)} · view on map
                      </a>
                      {s.status === 'Rejected' && s.reason && <p className="mt-1 text-xs text-slate-500">Reason: {s.reason}</p>}
                    </div>
                  </div>
                  {s.status === 'Pending' ? (
                    <div className="flex gap-2 sm:shrink-0">
                      <Button size="sm" className="flex-1 sm:flex-none" onClick={() => setApproving({ ...s })}>
                        <Check className="h-4 w-4" /> Approve
                      </Button>
                      <Button size="sm" variant="outline" className="flex-1 sm:flex-none" onClick={() => setRejecting(s)}>
                        <X className="h-4 w-4" /> Reject
                      </Button>
                    </div>
                  ) : (
                    <Badge tone={s.status === 'Approved' ? 'success' : 'neutral'}>
                      {s.status} {s.decidedAt ? fmtDate(s.decidedAt) : ''}
                    </Badge>
                  )}
                </li>
              ))}
            </ul>
            {meta && <Pagination page={meta.page} totalPages={meta.totalPages} onChange={setPage} label={`${meta.total} suggestions`} />}
          </>
        )}
      </Card>

      <Modal
        open={Boolean(approving)}
        onClose={() => setApproving(null)}
        title="Approve this stop?"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setApproving(null)}>
              Cancel
            </Button>
            <Button onClick={() => approve.mutate()} loading={approve.isPending} disabled={(approving?.name || '').trim().length < 2}>
              Approve and add
            </Button>
          </>
        }
      >
        {approving && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              It is added to the end of <strong>{approving.route?.name}</strong> and personnel can choose it straight away. You can fix the name first.
            </p>
            <div>
              <Label htmlFor="stopName">Stop name</Label>
              <Input id="stopName" value={approving.name} maxLength={80} onChange={(e) => setApproving((a) => ({ ...a, name: e.target.value }))} />
            </div>
            {approve.error && <p className="text-sm text-red-600">{approve.error.message}</p>}
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(rejecting)}
        onClose={() => setRejecting(null)}
        title="Reject this stop?"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setRejecting(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => reject.mutate()} loading={reject.isPending}>
              Reject
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            <strong>{rejecting?.name}</strong> will not be added.
          </p>
          <div>
            <Label htmlFor="reason">Reason (optional)</Label>
            <Input id="reason" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Too close to Mallam junction" />
          </div>
          {reject.error && <p className="text-sm text-red-600">{reject.error.message}</p>}
        </div>
      </Modal>
    </div>
  );
}
