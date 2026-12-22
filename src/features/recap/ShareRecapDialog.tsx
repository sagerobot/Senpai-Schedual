import * as Dialog from '@radix-ui/react-dialog';
import { Download, Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ErrorState } from '../../components/ErrorState';
import { Button } from '../../components/ui/Button';
import { DialogShell } from '../../components/ui/DialogShell';
import { Skeleton } from '../../components/ui/Skeleton';
import { recapKey, type Recap } from '../../lib/recap';
import { seasonLabel } from '../../routes/season';
import { drawRecapCard } from './recapCard';

interface Picture {
  file: File;
  url: string;
}

/**
 * The picture is drawn before any button is pressed: browsers only open the
 * share sheet straight from a tap, and drawing waits on the network.
 */
export function ShareRecapDialog({ recap, onClose }: { recap: Recap; onClose: () => void }) {
  const [picture, setPicture] = useState<Picture | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    drawRecapCard(recap).then(
      (blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setPicture({ file: new File([blob], `anime-recap-${recapKey(recap)}${recap.group === 'older' ? '-older-shows' : ''}.png`, { type: blob.type }), url });
      },
      (err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'The image could not be created.');
      },
    );
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [recap, attempt]);

  const canShare = picture !== null && (navigator.canShare?.({ files: [picture.file] }) ?? false);

  const share = async ({ file }: Picture) => {
    try {
      await navigator.share({ files: [file] });
    } catch (err) {
      // Closing the share sheet is not a failure.
      if (err instanceof DOMException && err.name === 'AbortError') return;
      toast.error("Couldn't open sharing. Save the image instead.");
    }
  };

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <DialogShell>
        <div className="p-5 pr-14">
          <Dialog.Title className="text-xl font-bold text-fg">Share your recap</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-fg-muted">
            Made on your device. Nobody sees it until you send it.
          </Dialog.Description>
        </div>
        <div className="min-h-0 flex-1 px-5">
          {error !== null ? (
            <ErrorState
              title="Couldn't make the image."
              detail={error}
              onRetry={() => {
                setError(null);
                setAttempt((n) => n + 1);
              }}
            />
          ) : picture ? (
            <img
              src={picture.url}
              alt={`${seasonLabel(recap)} recap: ${recap.episodes} episodes across ${recap.shows.length} shows`}
              className="mx-auto max-h-[52vh] rounded-inner border border-edge"
            />
          ) : (
            <Skeleton className="mx-auto aspect-[4/5] h-[52vh] max-w-full rounded-inner" />
          )}
        </div>
        <div className="flex gap-3 p-5">
          {canShare && (
            <Button variant="primary" className="flex-1" onClick={() => void share(picture)}>
              <Share2 className="h-4 w-4" aria-hidden="true" />
              Share
            </Button>
          )}
          {picture && (
            <a
              href={picture.url}
              download={picture.file.name}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-control border border-edge-strong bg-surface-3 px-4 text-sm font-medium text-fg-secondary transition-colors hover:border-accent-500 hover:text-fg focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Save image
            </a>
          )}
        </div>
      </DialogShell>
    </Dialog.Root>
  );
}
