import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Mic, Square, Upload, Trash2, Volume2, BellRing } from 'lucide-react';
import Card, { CardHeader } from '../ui/Card.jsx';
import Badge from '../ui/Badge.jsx';
import Button from '../ui/Button.jsx';
import { getAudioSettings, uploadStopAudio, deleteStopAudio } from '../../api/routes.js';
import { API_URL } from '../../api/client.js';

// Local dev audio is served by the API at /stop-audio/...; cloud audio is a full URL.
const playable = (url) => (/^https?:/.test(url) ? url : API_URL.replace(/\/api\/?$/, '') + url);

function useRecorder(onDone) {
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState('');
  const rec = useRef(null);
  useEffect(() => () => rec.current?.stream?.getTracks().forEach((t) => t.stop()), []);
  const start = async () => {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      const chunks = [];
      mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const type = (mr.mimeType || 'audio/webm').split(';')[0];
        onDone(new File([new Blob(chunks, { type })], `stop.${type.split('/')[1]}`, { type }));
      };
      mr.stream = stream;
      rec.current = mr;
      mr.start();
      setRecording(true);
    } catch {
      setError('The microphone could not be used. Allow it in the browser, or upload a file instead.');
    }
  };
  const stop = () => {
    rec.current?.stop();
    setRecording(false);
  };
  return { recording, start, stop, error, supported: typeof window !== 'undefined' && 'MediaRecorder' in window };
}

function StopRow({ route, stop, index, storage }) {
  const queryClient = useQueryClient();
  const fileRef = useRef(null);
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['route', route._id] });
    queryClient.invalidateQueries({ queryKey: ['routes'] });
  };
  const upload = useMutation({ mutationFn: (file) => uploadStopAudio(route._id, stop._id, file), onSuccess: refresh });
  const remove = useMutation({ mutationFn: () => deleteStopAudio(route._id, stop._id), onSuccess: refresh });
  const recorder = useRecorder((file) => upload.mutate(file));
  const busy = upload.isPending || remove.isPending;
  const error = upload.error?.message || remove.error?.message || recorder.error;

  return (
    <li className="px-5 py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">{index + 1}</span>
          <div className="min-w-0">
            <p className="font-medium text-slate-800 dark:text-slate-100">{stop.name}</p>
            {stop.audioUrl ? (
              <Badge tone="success" className="mt-1">
                <Volume2 className="h-3 w-3" /> Plays this recording
              </Badge>
            ) : (
              <Badge tone="warning" className="mt-1">
                <BellRing className="h-3 w-3" /> Generic ring + name on screen
              </Badge>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          {stop.audioUrl && <audio controls src={playable(stop.audioUrl)} className="h-9 w-full max-w-[16rem] sm:w-56" preload="none" />}
          {storage && (
            <>
              {recorder.supported &&
                (recorder.recording ? (
                  <Button type="button" size="sm" variant="danger" onClick={recorder.stop}>
                    <Square className="h-3.5 w-3.5" /> Stop
                  </Button>
                ) : (
                  <Button type="button" size="sm" variant="outline" onClick={recorder.start} disabled={busy}>
                    <Mic className="h-3.5 w-3.5" /> Record
                  </Button>
                ))}
              <Button type="button" size="sm" variant="outline" onClick={() => fileRef.current?.click()} loading={upload.isPending} disabled={busy || recorder.recording}>
                <Upload className="h-3.5 w-3.5" /> {stop.audioUrl ? 'Replace' : 'Upload'}
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) upload.mutate(f);
                }}
              />
            </>
          )}
          {stop.audioUrl && (
            <Button type="button" size="sm" variant="ghost" onClick={() => remove.mutate()} loading={remove.isPending} disabled={busy} aria-label={`Remove audio for ${stop.name}`}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>
      {recorder.recording && <p className="mt-2 text-sm font-medium text-red-600">Recording. Say the stop name clearly, then press Stop.</p>}
      {error && <p className="mt-2 text-sm text-red-600" role="alert">{error}</p>}
    </li>
  );
}

/** Recorded stop names for a saved route/area: upload, record, play or remove. */
export default function StopAudioCard({ route, className }) {
  const { data: settings } = useQuery({ queryKey: ['stop-audio-settings'], queryFn: getAudioSettings, staleTime: 10 * 60 * 1000 });
  const stops = [...(route?.stops || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).filter((s) => s._id);
  const withAudio = stops.filter((s) => s.audioUrl).length;
  return (
    <Card className={className}>
      <CardHeader
        title="Stop audio"
        subtitle={`A short recording of each stop name, played when a ring goes off. ${withAudio} of ${stops.length} recorded. Saved stops only: save new stops first.`}
      />
      {settings && !settings.storage && (
        <p className="mx-5 mb-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
          Audio storage is not set up on this server yet, so uploads are off. Stops still ring with the generic sound and show their name.
        </p>
      )}
      {stops.length ? (
        <ul className="divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
          {stops.map((s, i) => (
            <StopRow key={s._id} route={route} stop={s} index={i} storage={Boolean(settings?.storage)} />
          ))}
        </ul>
      ) : (
        <p className="px-5 pb-5 text-sm text-slate-500">No saved stops yet.</p>
      )}
      <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
        Renaming a stop removes its recording, so an old name is never played. Record it again after renaming.
      </p>
    </Card>
  );
}
