import { useEffect, useRef } from 'react';
import { FiImage, FiX } from 'react-icons/fi';
import { assetUrl } from '../../../auth/api';
import { MAX_IMAGE_MB, MAX_IMAGES } from './itemUtils';

const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
const MAX_BYTES = MAX_IMAGE_MB * 1024 * 1024;

// images: [{ id, url, path?, file? }] — `path` for saved images, `file` for new ones.
export default function ImagePicker({ images, onChange, onError }) {
  const inputRef = useRef(null);
  const latest = useRef(images);
  latest.current = images;

  // Free preview URLs when the form closes.
  useEffect(() => () => latest.current.forEach((img) => img.file && URL.revokeObjectURL(img.url)), []);

  const addFiles = (fileList) => {
    const files = [...fileList];
    const ok = files.filter((f) => TYPES.includes(f.type) && f.size <= MAX_BYTES);
    const room = MAX_IMAGES - images.length;
    if (files.some((f) => f.size > MAX_BYTES)) onError(`Images larger than ${MAX_IMAGE_MB} MB were skipped`);
    else if (ok.length < files.length) onError('Only JPG, PNG, WEBP, GIF or AVIF images can be added');
    else if (ok.length > room) onError(`An item can have up to ${MAX_IMAGES} images`);
    const added = ok.slice(0, Math.max(room, 0)).map((file) => ({
      id: `${file.name}-${file.lastModified}-${Math.random()}`,
      file,
      url: URL.createObjectURL(file),
    }));
    if (added.length) onChange([...images, ...added]);
  };

  const remove = (img) => {
    if (img.file) URL.revokeObjectURL(img.url);
    onChange(images.filter((i) => i.id !== img.id));
  };

  const makeCover = (img) => onChange([img, ...images.filter((i) => i.id !== img.id)]);

  return (
    <div className="imgpick">
      <div className="imgpick__grid">
        {images.map((img, i) => (
          <figure key={img.id} className="imgpick__thumb">
            <img src={img.file ? img.url : assetUrl(img.url)} alt="" />
            {i === 0 ? (
              <span className="imgpick__cover">Cover</span>
            ) : (
              <button type="button" className="imgpick__make" onClick={() => makeCover(img)}>
                Set as cover
              </button>
            )}
            <button type="button" className="imgpick__remove" onClick={() => remove(img)} aria-label="Remove image">
              <FiX />
            </button>
          </figure>
        ))}
        {images.length < MAX_IMAGES && (
          <button
            type="button"
            className="imgpick__add"
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              addFiles(e.dataTransfer.files);
            }}
          >
            <FiImage aria-hidden />
            <span>Add images</span>
            <small>or drop them here</small>
          </button>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={TYPES.join(',')}
        multiple
        hidden
        onChange={(e) => {
          addFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <small className="admin-muted">
        Up to {MAX_IMAGES} images, {MAX_IMAGE_MB} MB each. The first image is the cover.
      </small>
    </div>
  );
}
