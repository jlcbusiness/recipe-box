import type { CSSProperties } from 'react';
import type { MediaAssetDisplay } from '../../../lib/media/data';
import { FramedMediaImage } from '../../media/framed-media-image';
import { RecipeWillNotTryIcon } from '../recipe-will-not-try-icon';

type RecipeGridPhotoProps = {
  isWillNotTry: boolean;
  photo: MediaAssetDisplay;
  recipeName: string;
};

type RecipeGridPhotoFrameStyle = CSSProperties & {
  '--find-recipes-card-image-aspect-ratio': number;
  '--find-recipes-card-image-max-width': string;
};

export function RecipeGridPhoto({ isWillNotTry, photo, recipeName }: RecipeGridPhotoProps) {
  const crop = photo.crop;
  const rotated = crop?.rotation === 90 || crop?.rotation === 270;
  const orientedWidth = rotated ? photo.height : photo.width;
  const orientedHeight = rotated ? photo.width : photo.height;
  const aspectRatio = crop
    ? (crop.width * orientedWidth) / (crop.height * orientedHeight)
    : photo.display_width / photo.display_height;
  const frameStyle: RecipeGridPhotoFrameStyle = {
    '--find-recipes-card-image-aspect-ratio': aspectRatio,
    '--find-recipes-card-image-max-width': `${144 * aspectRatio}px`,
  };

  return (
    <span className="find-recipes-card-image-slot">
      <span className="find-recipes-card-image-frame" style={frameStyle}>
        <span className="find-recipes-card-image-fade">
          <FramedMediaImage
            alt={photo.description || `Photo of ${recipeName}`}
            className={`find-recipes-card-image${isWillNotTry ? ' find-recipes-card-image--will-not-try' : ''}`}
            crop={photo.crop}
            displayHeight={photo.display_height}
            displayWidth={photo.display_width}
            height={photo.height}
            src={photo.thumbnail_url}
            width={photo.width}
          />
        </span>
        {isWillNotTry && (
          <span aria-hidden="true" className="find-recipes-card-image-white-overlay" />
        )}
        {isWillNotTry && (
          <RecipeWillNotTryIcon
            className="find-recipes-will-not-try-mark"
            iconSize={36}
            size={48}
            whiteFill
          />
        )}
      </span>
    </span>
  );
}
