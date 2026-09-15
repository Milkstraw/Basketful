// P3-03 / spec 4.4a: the edit screen's photo control. A file input with
// accept="image/*" lets iOS offer the camera or the library; the chosen
// photo is resized and uploaded immediately (not deferred to form submit),
// same as the detail page's "Retry image" already does for a failed import
// copy.
import { Camera, ImageOff, Trash2 } from 'lucide-react';
import { useRef } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { reportError } from '@/lib/report';
import { useSignedImageUrl } from './images';
import { useRemoveRecipePhoto, useUploadRecipePhoto } from './photo';

export function PhotoField({
  recipeId,
  householdId,
  imagePath,
}: {
  recipeId: string;
  householdId: string;
  imagePath: string | null;
}) {
  const signed = useSignedImageUrl(imagePath);
  const upload = useUploadRecipePhoto(recipeId);
  const remove = useRemoveRecipePhoto(recipeId);
  const inputRef = useRef<HTMLInputElement>(null);
  const pending = upload.isPending || remove.isPending;

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    upload.mutate(
      { householdId, recipeId, file, previousPath: imagePath },
      {
        onError: (error) => {
          reportError(error, { action: 'upload recipe photo' });
          toast.error('Could not upload that photo. Try again.');
        },
      },
    );
  };

  const onRemove = () => {
    if (!imagePath) return;
    remove.mutate(imagePath, {
      onError: (error) => {
        reportError(error, { action: 'remove recipe photo' });
        toast.error('Could not remove the photo. Try again.');
      },
    });
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="text-label text-muted uppercase">Photo</p>
      <div className="flex items-center gap-3">
        {imagePath ? (
          signed.data ? (
            <img src={signed.data} alt="" className="size-20 shrink-0 rounded-card object-cover" />
          ) : (
            <Skeleton className="size-20 shrink-0 rounded-card" />
          )
        ) : (
          <div className="grid size-20 shrink-0 place-items-center rounded-card bg-sand text-muted">
            <ImageOff className="size-6" />
          </div>
        )}
        <div className="flex flex-col gap-2">
          <Button
            type="button"
            variant="surface"
            size="sm"
            disabled={pending}
            onClick={() => inputRef.current?.click()}
          >
            <Camera />{' '}
            {pending && upload.isPending ? 'Uploading…' : imagePath ? 'Replace photo' : 'Add photo'}
          </Button>
          {imagePath && (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={pending}
              onClick={onRemove}
            >
              <Trash2 /> {pending && remove.isPending ? 'Removing…' : 'Remove photo'}
            </Button>
          )}
        </div>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        aria-label={imagePath ? 'Replace photo' : 'Add photo'}
        onChange={onFile}
      />
    </div>
  );
}
