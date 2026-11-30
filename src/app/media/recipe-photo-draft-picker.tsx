'use client';

import { Camera, ImagePlus, Pencil, X } from 'lucide-react';
import Image from 'next/image';
import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MAX_IMAGE_UPLOAD_BYTES, MAX_RECIPE_PHOTOS } from '../../lib/media/rules';

type DraftPhoto = {
  file: File;
  previewUrl: string;
};

type RecipePhotoDraftPickerProps = {
  disabled?: boolean;
  nameField: ReactNode;
  onFilesChange: (files: File[]) => void;
};

const acceptedImageTypes = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

function centerDialogInVisualViewport(dialog: HTMLDialogElement) {
  const viewport = window.visualViewport;
  dialog.style.left = `${
    (viewport?.offsetLeft ?? 0) + (viewport?.width ?? window.innerWidth) / 2
  }px`;
  dialog.style.top = `${
    (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight) / 2
  }px`;
}

export function RecipePhotoDraftPicker({
  disabled = false,
  nameField,
  onFilesChange,
}: RecipePhotoDraftPickerProps) {
  const [photos, setPhotos] = useState<DraftPhoto[]>([]);
  const [error, setError] = useState('');
  const [mounted, setMounted] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const initialPhotosRef = useRef<DraftPhoto[]>([]);
  const photosRef = useRef(photos);
  photosRef.current = photos;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;

    const dialog = dialogRef.current;
    if (!dialog) return;

    const centerDialog = () => {
      if (dialog.open) centerDialogInVisualViewport(dialog);
    };

    const viewport = window.visualViewport;
    window.addEventListener('resize', centerDialog);
    viewport?.addEventListener('resize', centerDialog);
    viewport?.addEventListener('scroll', centerDialog);

    return () => {
      window.removeEventListener('resize', centerDialog);
      viewport?.removeEventListener('resize', centerDialog);
      viewport?.removeEventListener('scroll', centerDialog);
    };
  }, [mounted]);

  useEffect(
    () => () => {
      const previewUrls = new Set(
        [...photosRef.current, ...initialPhotosRef.current].map(({ previewUrl }) => previewUrl),
      );
      for (const previewUrl of previewUrls) {
        URL.revokeObjectURL(previewUrl);
      }
    },
    [],
  );

  function chooseFiles(selected: File[], input?: HTMLInputElement | null) {
    const availableSlots = Math.max(0, MAX_RECIPE_PHOTOS - photos.length);
    const additions: DraftPhoto[] = [];
    const errors: string[] = [];

    for (const file of selected) {
      if (additions.length >= availableSlots) {
        errors.push(`You can add up to ${MAX_RECIPE_PHOTOS} photos.`);
        break;
      }
      if (!acceptedImageTypes.has(file.type)) {
        errors.push(`${file.name}: choose a JPEG, PNG, WebP, or HEIC image.`);
        continue;
      }
      if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
        errors.push(`${file.name}: images must be 20 MiB or smaller.`);
        continue;
      }
      additions.push({ file, previewUrl: URL.createObjectURL(file) });
    }

    if (additions.length > 0) {
      const nextPhotos = [...photos, ...additions];
      setPhotos(nextPhotos);
      onFilesChange(nextPhotos.map(({ file }) => file));
    }
    setError(errors.join(' '));
    if (input) {
      input.value = '';
    }
  }

  function removePhoto(index: number) {
    const photo = photos[index];
    if (
      photo &&
      !initialPhotosRef.current.some((initialPhoto) => initialPhoto.previewUrl === photo.previewUrl)
    ) {
      URL.revokeObjectURL(photo.previewUrl);
    }
    if (!photo) return;
    const nextPhotos = photos.filter((_, photoIndex) => photoIndex !== index);
    setPhotos(nextPhotos);
    onFilesChange(nextPhotos.map(({ file }) => file));
  }

  function openPane() {
    initialPhotosRef.current = photos;
    setError('');
    const dialog = dialogRef.current;
    dialog?.showModal();
    if (dialog) centerDialogInVisualViewport(dialog);
    dialog?.querySelector<HTMLElement>('#recipe-photo-draft-title')?.focus();
  }

  function cancelPane() {
    const initialPhotos = initialPhotosRef.current;
    const initialPreviewUrls = new Set(initialPhotos.map(({ previewUrl }) => previewUrl));
    for (const photo of photosRef.current) {
      if (!initialPreviewUrls.has(photo.previewUrl)) {
        URL.revokeObjectURL(photo.previewUrl);
      }
    }
    setPhotos(initialPhotos);
    onFilesChange(initialPhotos.map(({ file }) => file));
    setError('');
    dialogRef.current?.close();
  }

  function finishPane() {
    const nextPhotos = photosRef.current;
    const retainedPreviewUrls = new Set(nextPhotos.map(({ previewUrl }) => previewUrl));
    for (const photo of initialPhotosRef.current) {
      if (!retainedPreviewUrls.has(photo.previewUrl)) {
        URL.revokeObjectURL(photo.previewUrl);
      }
    }
    initialPhotosRef.current = nextPhotos;
    setError('');
    dialogRef.current?.close();
  }

  return (
    <div className="recipe-draft-photo-picker">
      <div className="recipe-name-media-row">
        {nameField}
        <div className="media-manager media-manager-photos">
          <button
            aria-label="Manage recipe photos"
            className="recipe-photo-manager-trigger"
            disabled={disabled}
            onClick={openPane}
            title="Manage recipe photos"
            type="button"
          >
            {photos[0] ? (
              <span className="recipe-photo-manager-frame">
                <Image
                  alt=""
                  className="recipe-photo-manager-image"
                  height={96}
                  src={photos[0].previewUrl}
                  unoptimized
                  width={96}
                />
                <span aria-hidden="true" className="recipe-photo-manager-pencil">
                  <Pencil size={15} />
                </span>
              </span>
            ) : (
              <Camera aria-hidden="true" size={18} />
            )}
          </button>
        </div>
      </div>
      {mounted &&
        createPortal(
          <dialog
            aria-labelledby="recipe-photo-draft-title"
            className="media-manager-dialog recipe-photo-draft-dialog"
            onCancel={(event) => {
              event.preventDefault();
              cancelPane();
            }}
            onPaste={(event) => {
              const files = Array.from(event.clipboardData.items)
                .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
                .map((item) => item.getAsFile())
                .filter((file): file is File => file !== null);
              event.preventDefault();
              if (files.length === 0) {
                setError(
                  'The clipboard does not contain an image. Copy an image or choose one from your device.',
                );
                return;
              }
              chooseFiles(files);
            }}
            ref={dialogRef}
          >
            <div className="media-manager-heading">
              <h2 id="recipe-photo-draft-title" tabIndex={-1}>
                Manage recipe photos
              </h2>
            </div>
            <textarea
              aria-label="Paste an image here"
              className="media-manager-paste-hint"
              onChange={(event) => {
                event.currentTarget.value = '';
              }}
              placeholder="Paste an image: press Ctrl+V or Command+V, or tap and hold here and choose Paste."
              rows={2}
              spellCheck={false}
              tabIndex={-1}
            />
            <div className="media-manager-actions media-manager-photo-meta">
              <span className="media-manager-count">
                {photos.length} of {MAX_RECIPE_PHOTOS} photos
              </span>
              {error && (
                <p className="media-manager-error" role="alert">
                  {error}
                </p>
              )}
            </div>
            <ul
              aria-label="Selected recipe photos"
              className="recipe-photo-grid recipe-photo-draft-grid"
            >
              {photos.map((photo, index) => (
                <li
                  className="recipe-photo-grid-item recipe-photo-draft-item"
                  key={photo.previewUrl}
                >
                  <Image
                    alt=""
                    className="recipe-photo-grid-image"
                    height={256}
                    src={photo.previewUrl}
                    unoptimized
                    width={256}
                  />
                  <button
                    aria-label={`Remove selected photo ${index + 1}`}
                    className="recipe-photo-remove-icon"
                    disabled={disabled}
                    onClick={() => removePhoto(index)}
                    title={`Remove selected photo ${index + 1}`}
                    type="button"
                  >
                    <X aria-hidden="true" size={12} />
                  </button>
                </li>
              ))}
              {photos.length < MAX_RECIPE_PHOTOS && (
                <>
                  <li className="recipe-photo-add-tile">
                    <label className="recipe-photo-add-action" title="Add photo">
                      <ImagePlus aria-hidden="true" size={30} />
                      <span>Add photo</span>
                      <input
                        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                        aria-label="Choose recipe photos"
                        disabled={disabled}
                        multiple
                        onChange={(event) =>
                          chooseFiles(
                            Array.from(event.currentTarget.files ?? []),
                            event.currentTarget,
                          )
                        }
                        type="file"
                      />
                    </label>
                  </li>
                  <li className="recipe-photo-add-tile recipe-photo-camera-tile">
                    <label className="recipe-photo-add-action" title="Take photo">
                      <Camera aria-hidden="true" size={30} />
                      <span>Take photo</span>
                      <input
                        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                        aria-label="Take photo with camera"
                        capture="environment"
                        disabled={disabled}
                        onChange={(event) =>
                          chooseFiles(
                            Array.from(event.currentTarget.files ?? []),
                            event.currentTarget,
                          )
                        }
                        type="file"
                      />
                    </label>
                  </li>
                </>
              )}
            </ul>
            <div className="media-manager-dialog-footer">
              <button className="recipe-secondary-button" onClick={cancelPane} type="button">
                Cancel
              </button>
              <button className="recipe-primary-button" onClick={finishPane} type="button">
                Done
              </button>
            </div>
          </dialog>,
          document.body,
        )}
    </div>
  );
}
