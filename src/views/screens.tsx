import { type ProjectMessage, type StoredFile, isImage } from "../lib/workspace";
import { opensInTab } from "./files";
import { Icon } from "./portal-ui";

/** A mockup's screens with the comments pinned to them, in the portal and in admin. */

export interface Numbered {
  m: ProjectMessage;
  n: number;
}

/** Each comment on these screens with its number, in the order they were written. */
export function numberPins(messages: ProjectMessage[], files: StoredFile[]): Numbered[] {
  const on = new Set(files.map((f) => f.id));
  return messages.filter((m) => m.pin_file_id && on.has(m.pin_file_id)).map((m, i) => ({ m, n: i + 1 }));
}

export function OtherFiles({ files, base }: { files: StoredFile[]; base: string }) {
  return files.length ? (
    <ul class="file-list">
      {files.map((f) => (
        <li>
          <a href={`${base}/${f.id}`} {...opensInTab(f)}>
            <Icon name="file" />
            <span>{f.name}</span>
          </a>
        </li>
      ))}
    </ul>
  ) : null;
}

/** A mockup's screens. A click on one leaves a comment on that spot (files.js); the numbers are the comments already there. */
export function Screens({ title, files, pins, base, action, topic }: { title: string; files: StoredFile[]; pins: Numbered[]; base: string; action?: string; topic: string }) {
  const images = files.filter(isImage);
  return (
    <>
      {images.map((f, i) => (
        <figure class="screen shot">
          <div class="shot-on" data-pin-file={action ? f.id : undefined}>
            <img src={`${base}/${f.id}`} alt={images.length > 1 ? `${title}, screen ${i + 1} of ${images.length}` : title} loading={i > 1 ? "lazy" : undefined} />
            {pins
              .filter((p) => p.m.pin_file_id === f.id)
              .map(({ m, n }) => (
                <a
                  class={m.pin_done_at ? "pin pin-done" : "pin"}
                  id={`pin-${n}`}
                  href={`#m${m.id}`}
                  style={`left:${(m.pin_x! * 100).toFixed(2)}%;top:${(m.pin_y! * 100).toFixed(2)}%`}
                  title={`${m.author_name}: ${m.body.slice(0, 140)}`}
                  aria-label={`Comment ${n} from ${m.author_name}`}
                >
                  {n}
                </a>
              ))}
          </div>
          <figcaption>
            <span>{images.length > 1 ? `Screen ${i + 1} of ${images.length}` : f.name}</span>
            <a href={`${base}/${f.id}`} data-view target="_blank" rel="noopener">
              Full size
            </a>
          </figcaption>
        </figure>
      ))}
      <OtherFiles files={files.filter((f) => !isImage(f))} base={base} />
      {action && images.length > 0 && (
        <template id="pin-form">
          <form method="post" action={action} enctype="multipart/form-data" class="pin-form write">
            <input type="hidden" name="topic" value={topic} />
            <input type="hidden" name="pin_file" />
            <input type="hidden" name="pin_x" />
            <input type="hidden" name="pin_y" />
            <label>
              <span class="sr-only">Comment on this spot</span>
              <textarea name="body" rows={3} maxlength={10000} required placeholder="What should change here?" data-send />
            </label>
            <div class="pin-form-go">
              <button class="btn btn-ghost btn-small" type="button" data-pin-cancel>
                Cancel
              </button>
              <button class="btn btn-small" type="submit">
                Comment
              </button>
            </div>
          </form>
        </template>
      )}
    </>
  );
}
