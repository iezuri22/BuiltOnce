import { MAX_FILES, type StoredFile, isImage, opensInBrowser } from "../lib/workspace";

/** Attachments, the same in the portal and in admin. Styled by files.css; files.js shrinks pictures and lists what's chosen. */

const DOCUMENTS = "image/*,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,video/mp4,video/quicktime";

export const Clip = () => (
  <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M20 11.4l-8.3 8.3a5.2 5.2 0 0 1-7.4-7.4L12.9 3.7a3.5 3.5 0 0 1 4.9 4.9l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.7-7.7" />
  </svg>
);

/** A button that opens the file picker, with what's been chosen listed under it. */
export function AttachField({ label = "Attach files" }: { label?: string }) {
  return (
    <div class="attach">
      <label class="attach-pick">
        <input type="file" name="files" multiple accept={DOCUMENTS} data-attach={String(MAX_FILES)} />
        <Clip />
        <span>{label}</span>
      </label>
      <ul class="attach-list" hidden />
      <p class="attach-error" role="alert" hidden />
    </div>
  );
}

/** "PDF", "XLSX". */
export const fileKind = (f: Pick<StoredFile, "name">): string => /\.([a-z0-9]{1,4})$/i.exec(f.name)?.[1]?.toUpperCase() ?? "FILE";

/** Pictures and PDFs open in a new tab; anything else downloads. */
export const opensInTab = (f: Pick<StoredFile, "name" | "type">) => (opensInBrowser(f) ? { target: "_blank", rel: "noopener" } : { download: f.name });

export function fileSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** What's attached: pictures as thumbnails, everything else by name. */
export function Attachments({ files, base }: { files: StoredFile[]; base: "/portal/files" | "/admin/files" }) {
  if (!files.length) return null;
  const images = files.filter(isImage);
  const others = files.filter((f) => !isImage(f));
  return (
    <div class="attached">
      {images.length > 0 && (
        <ul class="attached-images">
          {images.map((f) => (
            <li>
              <a href={`${base}/${f.id}`} data-view target="_blank" rel="noopener">
                <img src={`${base}/${f.id}`} alt={f.name} loading="lazy" />
              </a>
            </li>
          ))}
        </ul>
      )}
      {others.length > 0 && (
        <ul class="attached-files">
          {others.map((f) => (
            <li>
              <a href={`${base}/${f.id}`} {...opensInTab(f)}>
                <b>{fileKind(f)}</b>
                <span>
                  {f.name}
                  <small>{fileSize(f.size)}</small>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
