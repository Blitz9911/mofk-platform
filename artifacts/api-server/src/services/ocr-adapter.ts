import { parseInvoiceText } from "../lib/invoice-ocr.mjs";

export type InvoiceExtract = {
  available: boolean;
  services: string[];
  fields: {
    date?: string | null;
    workshopName?: string | null;
    totalSar?: number | null;
    odometerKm?: number | null;
  } | null;
  reason?: string;
};

type OpenAIResponsesClient = {
  responses: {
    create: (
      body: Record<string, unknown>,
      options?: { signal?: AbortSignal },
    ) => Promise<{ output_text?: string | null }>;
  };
};

const SERVICE_TYPES = [
  "oil_change",
  "air_filter",
  "brake_inspection",
  "battery_check",
  "transmission_fluid",
  "coolant_flush",
  "spark_plugs",
  "timing_belt",
  "wheel_alignment",
  "ac_service",
  "tire_rotation",
] as const;

function emptyExtract(reason: string): InvoiceExtract {
  return { available: false, services: [], fields: null, reason };
}

function fromParsedText(text: string, reason?: string): InvoiceExtract {
  const parsed = parseInvoiceText(text);
  return {
    available: parsed.available,
    services: Array.isArray(parsed.services) ? parsed.services.filter((item) => SERVICE_TYPES.includes(item as (typeof SERVICE_TYPES)[number])) : [],
    fields: parsed.fields,
    reason: parsed.available ? undefined : reason,
  };
}

async function createOpenAiClient(apiKey?: string): Promise<OpenAIResponsesClient | null> {
  if (!apiKey) return null;
  const dynamicImport = new Function("specifier", "return import(specifier)") as (
    specifier: string,
  ) => Promise<{ default: new (options: { apiKey: string }) => OpenAIResponsesClient }>;
  const { default: OpenAI } = await dynamicImport("openai");
  return new OpenAI({ apiKey });
}

async function transcribeInvoiceImage(imageBase64: string, mimeType: string): Promise<string | null> {
  const client = await createOpenAiClient(process.env.OPENAI_API_KEY);
  if (!client) return null;

  const model = process.env.OPENAI_MODEL || "gpt-5-mini";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await client.responses.create(
      {
        model,
        store: false,
        input: [
          {
            role: "user",
            content: [
              {
                type: "input_text",
                text: "انسخ كل النص الظاهر على فاتورة الصيانة حرفياً. لا تخمّن بنوداً غير مكتوبة. أعد JSON فقط {\"rawText\":\"...\"}.",
              },
              {
                type: "input_image",
                image_url: `data:${mimeType};base64,${imageBase64}`,
              },
            ],
          },
        ],
        text: {
          format: {
            type: "json_schema",
            name: "invoice_ocr_text",
            strict: true,
            schema: {
              type: "object",
              additionalProperties: false,
              required: ["rawText"],
              properties: {
                rawText: { type: "string" },
              },
            },
          },
        },
      },
      { signal: controller.signal },
    );
    const parsed = JSON.parse(String(response.output_text || "{}")) as { rawText?: unknown };
    return typeof parsed.rawText === "string" ? parsed.rawText : "";
  } finally {
    clearTimeout(timeout);
  }
}

/** Keyword-match extracted text. Vision only transcribes; unmatched services are never added. */
export async function extractInvoiceFromImage(input?: {
  text?: string;
  imageBase64?: string;
  mimeType?: string;
}): Promise<InvoiceExtract> {
  const text = String(input?.text || "").trim();
  if (text) {
    return fromParsedText(text);
  }

  const imageBase64 = String(input?.imageBase64 || "").replace(/^data:[^;]+;base64,/, "");
  if (!imageBase64) {
    return emptyExtract("missing_image");
  }
  if (imageBase64.length > 5_500_000) {
    return emptyExtract("image_too_large");
  }

  if (!process.env.OPENAI_API_KEY) {
    return emptyExtract("ocr_provider_not_configured");
  }

  try {
    const rawText = await transcribeInvoiceImage(imageBase64, input?.mimeType || "image/jpeg");
    if (rawText == null) {
      return emptyExtract("ocr_provider_not_configured");
    }
    if (!rawText.trim()) {
      return emptyExtract("no_text_found");
    }
    return fromParsedText(rawText, "no_known_services");
  } catch {
    return emptyExtract("ocr_provider_error");
  }
}
