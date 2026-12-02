import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { NextResponse } from "next/server";
import { ImageResponse } from "next/og";
import { getCurrentUser } from "@/features/auth/session";
import { isBlogPublisher } from "@/features/blog/blog-access";
import { blogCategory } from "@/features/blog/blog-categories";
import { findGeneratedCover } from "@/features/blog/blog.repository";
import { internalError } from "@/lib/api-response";

// Logo colors as hex: the image renderer does not read the CSS tokens (as src/app/opengraph-image.tsx).
const NAVY = "#011541";
const DEEP = "#04256b";
const SKY = "#05b4fd";
const PAPER = "#fbf9f5";
const MUTED = "#c6d4ee";

const SIZE = { width: 1280, height: 720 };

/** A line of the series' points across the bottom of the cover: data, not decoration. */
function sparkline(values: readonly number[], width: number, height: number) {
  if (values.length < 3) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  return values.map((value, index) => `${index === 0 ? "M" : "L"}${((index / (values.length - 1)) * width).toFixed(1)},${(height - ((value - min) / span) * height).toFixed(1)}`).join(" ");
}

/**
 * The cover of a post drafted with AI that has no image of its own: its
 * category and title in the brand's colors, and the line of its first series.
 * No image of anyone else. Public while the post is; before, only for who publishes.
 */
export async function GET(_request: Request, { params }: RouteContext<"/blog/[slug]/portada">) {
  try {
    const { slug } = await params;
    const cover = /^[a-z0-9-]{1,120}$/.test(slug) ? await findGeneratedCover(slug) : null;
    if (!cover) return NextResponse.json({ error: "Imagen no encontrada." }, { status: 404 });
    if (!cover.isPublic) {
      const user = await getCurrentUser();
      if (!user?.emailVerified || !isBlogPublisher(user.email)) return NextResponse.json({ error: "Imagen no encontrada." }, { status: 404 });
    }
    const logo = await readFile(join(process.cwd(), "public/brand/valuaxis-soft-oscuro.png"));
    const series = cover.ai?.series[0];
    const path = series ? sparkline(series.points.map((point) => point.value), 1120, 120) : null;
    const title = cover.title.length > 110 ? `${cover.title.slice(0, 107).trimEnd()}…` : cover.title;
    const image = new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "56px 80px", background: `linear-gradient(135deg, ${NAVY} 0%, ${DEEP} 100%)`, color: PAPER, fontFamily: "sans-serif" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            {/* Drawn by the image renderer, not a page: next/image does not apply. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`data:image/png;base64,${logo.toString("base64")}`} width={252} height={80} alt="" />
            <div style={{ display: "flex", fontSize: 26, fontWeight: 700, letterSpacing: 3, color: SKY, textTransform: "uppercase" }}>{blogCategory(cover.category)?.label ?? "Blog"}</div>
          </div>
          <div style={{ display: "flex", fontSize: title.length > 70 ? 54 : 64, fontWeight: 700, lineHeight: 1.1, letterSpacing: -1 }}>{title}</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {path ? (
              <svg width="1120" height="120" viewBox="-4 -4 1128 128">
                <path d={path} fill="none" stroke={SKY} strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
              </svg>
            ) : null}
            <div style={{ display: "flex", fontSize: 24, color: MUTED }}>{series ? `${series.label} · ${series.source}` : "Blog de valuación · Valuaxis Soft"}</div>
          </div>
        </div>
      ),
      SIZE,
    );
    image.headers.set("Cache-Control", cover.isPublic ? "public, max-age=3600" : "private, no-store");
    return image;
  } catch (error) {
    return internalError("BLOG_GENERATED_COVER", error, "No se pudo dibujar la portada.");
  }
}
