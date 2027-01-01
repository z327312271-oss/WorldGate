import { breachCutoutMethod, createBreachVisualCutout, persistPngBuffer,
  type BreachKeyColor, type BreachVisualCutoutOptions, type BreachVisualCutoutResult } from "./breachCutout";
import { ensurePngDataUrl } from "./imageUtils";
import type { generateCharacterPackageEditImage } from "./modelCalls";

export async function resolveCharacterPortraitCutout({
  generated,
  keyColor,
  options,
  label,
  transparentOutput = false,
}: {
  generated: Awaited<ReturnType<typeof generateCharacterPackageEditImage>>;
  keyColor: BreachKeyColor;
  options: BreachVisualCutoutOptions;
  label: string;
  transparentOutput?: boolean;
}) {
  if (transparentOutput && generated.alpha?.meaningful) {
    const cutoutImage =
      generated.url ||
      (await persistPngBuffer(
        Buffer.from(
          String(await ensurePngDataUrl(generated.dataUrl)).split(",", 2)[1] ||
            "",
          "base64",
        ),
        "character_portrait_cutout",
      ));
    return {
      cutoutImage,
      cutoutMeta: {
        method: "provider_alpha_png_v1",
        skipped: false,
        source: "provider_transparent_png",
        providerAlpha: generated.alpha,
        fixedBackgroundColor: keyColor.hex,
        createdAt: Date.now(),
      },
    };
  }

  return cutCharacterImage(generated.dataUrl, keyColor.hex, label, options);
}

/** Shared by designs, poses, expression sheets and individual variants. */
export async function cutCharacterImage(image: string, background: string, label: string,
  options: BreachVisualCutoutOptions = {}): Promise<BreachVisualCutoutResult> {
  try {
    return await createBreachVisualCutout(
      image,
      "character",
      background,
      options,
    );
  } catch (error) {
    console.warn("[character-portrait:cutout]", {
      message: error instanceof Error ? error.message : String(error),
      label,
    });
    return {
      cutoutImage: "",
      cutoutMeta: {
        method: breachCutoutMethod,
        skipped: true,
        reason: error instanceof Error ? error.message : String(error),
        fixedBackgroundColor: background,
      },
    };
  }
}
