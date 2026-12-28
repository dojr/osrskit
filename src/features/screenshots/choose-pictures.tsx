import { Checkbox } from "@base-ui/react/checkbox";
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  choose,
  drawCopy,
  editsOf,
  hideable,
  partsOf,
  readBitmap,
  showPictures,
  useKept,
  type Choice,
  type Hideable,
  type Parts,
} from "./picture-copy";
import type { Box } from "./picture-parts";
import type { Highlight } from "../timeline/timeline";

/** Only a few at a time, as each is decoded in full. */
const lines: Promise<unknown>[] = [];
let turn = 0;
function inLine<T>(work: () => Promise<T>) {
  const line = turn++ % 3;
  const result = (lines[line] ?? Promise.resolve()).then(work);
  lines[line] = result.catch(() => {});
  return result;
}

/** A picture as others will see it. */
function Copy({
  hash,
  choice,
  most,
  ready,
  ...pointer
}: {
  hash: string;
  choice?: Choice;
  /** How wide it is at most. */
  most: number;
  ready?: (parts: Parts) => void;
} & Pick<
  React.ComponentProps<"canvas">,
  "onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel"
>) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const bitmap = useRef<{ hash: string; bitmap: ImageBitmap }>(undefined);
  useEffect(
    () => () => {
      bitmap.current?.bitmap.close();
      bitmap.current = undefined;
    },
    [],
  );
  useEffect(() => {
    let gone = false;
    async function draw() {
      const parts = await partsOf(hash);
      // Only the large one is drawn again and again.
      const large = most > 480;
      const kept = bitmap.current;
      const read = kept?.hash === hash ? kept.bitmap : await readBitmap(hash);
      if (!gone && ref.current) {
        drawCopy(ref.current, read, editsOf(parts, choice), most);
        ready?.(parts);
      }
      if (large && !gone) bitmap.current = { hash, bitmap: read };
      else read.close();
    }
    (most > 480 ? draw() : inLine(async () => !gone && draw())).catch(
      () => !gone && setFailed(true),
    );
    return () => {
      gone = true;
    };
  }, [hash, choice, most, ready]);
  return failed ? (
    <span className="share-missing">Couldn't load</span>
  ) : (
    <canvas ref={ref} width={16} height={10} {...pointer} />
  );
}

/** From one corner to the other, in parts of the whole picture. */
const boxOf = (
  a: { x: number; y: number },
  b: { x: number; y: number },
): Box => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(a.x - b.x),
  height: Math.abs(a.y - b.y),
});

/** Chooses what is hidden in a picture, by name or by dragging over it. */
function Editor({
  hash,
  choice = {},
  all,
}: {
  hash: string;
  choice?: Choice;
  /** Every picture there is. */
  all: string[];
}) {
  const { choices } = useKept();
  const [parts, setParts] = useState<Parts>();
  const [from, setFrom] = useState<{ x: number; y: number }>();
  const [to, setTo] = useState<{ x: number; y: number }>();
  const { shown = [], boxes = [], out } = choice;
  const crop = parts && editsOf(parts, choice).crop;
  /** Where the pointer is in the whole picture. */
  function at({ currentTarget, clientX, clientY }: ReactPointerEvent) {
    const { left, top, width, height } = currentTarget.getBoundingClientRect();
    const within = (value: number) => Math.max(0, Math.min(1, value));
    return {
      x:
        (crop!.x + within((clientX - left) / width) * crop!.width) /
        parts!.width,
      y:
        (crop!.y + within((clientY - top) / height) * crop!.height) /
        parts!.height,
    };
  }
  const drag = from && to && boxOf(from, to);
  function end() {
    // A press that did not move is not one.
    if (drag && drag.width > 0.005 && drag.height > 0.005)
      choose([hash], { boxes: [...boxes, drag] });
    setFrom(undefined);
    setTo(undefined);
  }
  const percent = (value: number) => value * 100 + "%";
  return (
    <div className="share-editor">
      <div className="share-canvas" data-out={out || undefined}>
        <Copy
          hash={hash}
          choice={choice}
          most={1600}
          ready={setParts}
          onPointerDown={(event) => {
            if (!crop || event.button) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            setFrom(at(event));
            setTo(undefined);
          }}
          onPointerMove={(event) => from && setTo(at(event))}
          onPointerUp={end}
          onPointerCancel={() => {
            setFrom(undefined);
            setTo(undefined);
          }}
        />
        {drag && crop && parts && (
          <span
            className="share-drag"
            style={{
              left: percent((drag.x * parts.width - crop.x) / crop.width),
              top: percent((drag.y * parts.height - crop.y) / crop.height),
              width: percent((drag.width * parts.width) / crop.width),
              height: percent((drag.height * parts.height) / crop.height),
            }}
          />
        )}
      </div>
      <p>
        {parts && !parts.sure && !shown.includes("chat")
          ? "We couldn't find the chat here, so check that it's hidden. "
          : ""}
        Drag over anything else you want to hide, such as names.
      </p>
      <fieldset className="share-hide">
        <legend className="sr-only">Hide</legend>
        {(Object.keys(hideable) as Hideable[]).map((part) => (
          <label key={part}>
            <Checkbox.Root
              className="osrs-checkbox osrs-sprite"
              checked={!shown.includes(part)}
              onCheckedChange={(hidden) =>
                choose([hash], {
                  shown: hidden
                    ? shown.filter((other) => other !== part)
                    : [...shown, part],
                })
              }
            />
            Hide {hideable[part].toLowerCase()}
          </label>
        ))}
      </fieldset>
      <div className="share-actions">
        {boxes.length > 0 && (
          <Button
            size="sm"
            variant="tile"
            onClick={() => choose([hash], { boxes: boxes.slice(0, -1) })}
          >
            Undo last box
          </Button>
        )}
        <Button
          size="sm"
          variant="tile"
          title="Hide these parts in every picture. Boxes you dragged stay on this one."
          disabled={all.every((other) =>
            Object.keys(hideable).every(
              (part) =>
                shown.includes(part as Hideable) ===
                !!choices[other]?.shown?.includes(part as Hideable),
            ),
          )}
          onClick={() => choose(all, { shown })}
        >
          Use for all
        </Button>
        <Button
          size="sm"
          variant="tile"
          onClick={() => choose([hash], { out: !out })}
        >
          {out ? "Show picture" : "Leave out"}
        </Button>
      </div>
    </div>
  );
}

/** Chooses the pictures that others see, and what is hidden in each. */
export function ChoosePictures({
  pictures,
}: {
  pictures: Map<string, Highlight>;
}) {
  const { on, choices } = useKept();
  const [open, setOpen] = useState<string>();
  // Stays while the window closes.
  const [last, setLast] = useState(open);
  if (open && open !== last) setLast(open);
  const all = [...pictures.keys()];
  return (
    <>
      <div className="share-options">
        <label>
          Show my pictures
          <Checkbox.Root
            className="osrs-checkbox osrs-sprite"
            checked={on}
            onCheckedChange={showPictures}
          />
        </label>
      </div>
      {on && (
        <>
          <p>
            This is what others see. Press a picture to hide more or less of it,
            or to leave it out.
          </p>
          <ul className="share-shots">
            {all.map((hash) => {
              const { title } = pictures.get(hash)!;
              const out = choices[hash]?.out;
              return (
                <li key={hash}>
                  <button
                    data-out={out || undefined}
                    aria-label={title + (out ? ", left out" : "")}
                    title={title}
                    onClick={() => setOpen(hash)}
                  >
                    <Copy hash={hash} choice={choices[hash]} most={320} />
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <Dialog
        open={!!open}
        onOpenChange={(open) => !open && setOpen(undefined)}
      >
        {last && pictures.has(last) && (
          <DialogContent
            title={pictures.get(last)!.title}
            className="share-editor-window"
          >
            <Editor key={last} hash={last} choice={choices[last]} all={all} />
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
