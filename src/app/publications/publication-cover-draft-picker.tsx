'use client';

import { ImagePlus, Pencil, X } from 'lucide-react';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MAX_IMAGE_UPLOAD_BYTES } from '../../lib/media/rules';
import type { PublicationOption, PublicationType } from '../../lib/recipes/data';
import { PublicationCover } from './publication-cover';

const acceptedCoverTypes = new Set([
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

export function PublicationCoverDraftPicker({
  file,
  previewUrl,
  publicationName,
  publicationType,
  disabled,
  onFileChange,
}: {
  file: File | null;
  previewUrl: string;
  publicationName: string;
  publicationType: Exclude<PublicationType, 'collection'>;
  disabled: boolean;
  onFileChange: (file: File | null) => void;
}) {
  const [error, setError] = useState('');
  const [mounted, setMounted] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const initialFileRef = useRef<File | null>(null);
  const draftPublication: PublicationOption = {
    id: 'draft-publication',
    name:
      publicationName.trim() ||
      (publicationType === 'book' ? 'Book' : publicationType === 'magazine' ? 'Magazine' : 'Site'),
    publication_type: publicationType,
    author: null,
    edition: null,
    isbn: null,
    retailer_url: null,
    site_url: null,
  };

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

  function chooseFile(selected: File | null) {
    if (!selected) return;
    setError('');
    if (!acceptedCoverTypes.has(selected.type)) {
      setError(`${selected.name}: choose a JPEG, PNG, WebP, or HEIC image.`);
      return;
    }
    if (selected.size > MAX_IMAGE_UPLOAD_BYTES) {
      setError(`${selected.name}: images must be 20 MiB or smaller.`);
      return;
    }
    onFileChange(selected);
  }

  function openPane() {
    initialFileRef.current = file;
    setError('');
    const dialog = dialogRef.current;
    dialog?.showModal();
    if (dialog) centerDialogInVisualViewport(dialog);
    dialog?.querySelector<HTMLElement>('#publication-cover-draft-title')?.focus();
  }

  function cancelPane() {
    onFileChange(initialFileRef.current);
    setError('');
    dialogRef.current?.close();
  }

  function finishPane() {
    setError('');
    dialogRef.current?.close();
  }

  return (
    <>
      <div className="media-manager media-manager-cover publication-cover-draft-picker">
        <button
          aria-label="Manage publication cover"
          className="publication-cover-manager-trigger"
          disabled={disabled}
          onClick={openPane}
          title="Manage publication cover"
          type="button"
        >
          {previewUrl ? (
            <Image
              alt=""
              className="publication-cover-manager-image"
              height={96}
              src={previewUrl}
              unoptimized
              width={72}
            />
          ) : (
            <PublicationCover publication={draftPublication} />
          )}
          <span aria-hidden="true" className="publication-cover-manager-pencil">
            <Pencil size={15} />
          </span>
        </button>
      </div>
      {mounted &&
        createPortal(
          <dialog
            aria-labelledby="publication-cover-draft-title"
            className="media-manager-dialog publication-cover-draft-dialog"
            onCancel={(event) => {
              event.preventDefault();
              cancelPane();
            }}
            onPaste={(event) => {
              const imageItems = Array.from(event.clipboardData.items).filter(
                (item) => item.kind === 'file' && item.type.startsWith('image/'),
              );
              const imageFiles = imageItems
                .map((item) => item.getAsFile())
                .filter((selected): selected is File => selected !== null);
              event.preventDefault();
              if (imageFiles.length === 0) {
                setError(
                  'The clipboard does not contain an image. Copy an image or choose one from your device.',
                );
                return;
              }
              chooseFile(imageFiles[0] ?? null);
            }}
            ref={dialogRef}
          >
            <div className="media-manager-heading">
              <h2 id="publication-cover-draft-title" tabIndex={-1}>
                Manage publication cover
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
            <div className="publication-cover-editor-preview">
              {previewUrl ? (
                <Image
                  alt=""
                  className="publication-cover-editor-image"
                  height={240}
                  src={previewUrl}
                  unoptimized
                  width={180}
                />
              ) : (
                <PublicationCover publication={draftPublication} />
              )}
              {file && (
                <button
                  aria-label="Remove cover image"
                  className="publication-cover-editor-remove"
                  onClick={() => {
                    onFileChange(null);
                    setError('');
                  }}
                  title="Remove cover image"
                  type="button"
                >
                  <X aria-hidden="true" size={17} />
                </button>
              )}
            </div>
            <p className="publication-cover-draft-file-name" role="status">
              {file?.name ?? 'No cover image selected'}
            </p>
            <div className="publication-cover-draft-actions">
              <label
                className="recipe-secondary-button media-icon-action"
                title="Choose cover image"
              >
                <ImagePlus aria-hidden="true" size={20} />
                <input
                  accept="image/jpeg,.jpg,.jpeg,image/png,image/webp,image/heic,image/heif"
                  aria-label="Choose cover image"
                  disabled={disabled}
                  onChange={(event) => {
                    chooseFile(event.currentTarget.files?.[0] ?? null);
                    event.currentTarget.value = '';
                  }}
                  type="file"
                />
              </label>
              <div className="publication-cover-editor-buttons">
                <button className="recipe-secondary-button" onClick={cancelPane} type="button">
                  Cancel
                </button>
                <button className="recipe-primary-button" onClick={finishPane} type="button">
                  Done
                </button>
              </div>
            </div>
            {error && (
              <p className="media-manager-error" role="alert">
                {error}
              </p>
            )}
          </dialog>,
          document.body,
        )}
    </>
  );
}
