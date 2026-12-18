import axios from "axios";
import { describe, expect, it, vi } from "vitest";
import {
  convertToGrayscale,
  exportProcessedImage,
  processImage,
} from "./imageService";

vi.mock("axios", () => ({
  default: {
    post: vi.fn(),
  },
}));

const mockedPost = vi.mocked(axios.post);
const sourceImage = new Blob(["source"], { type: "image/png" });
const resultImage = new Blob(["result"], { type: "image/png" });

function getPostedFormData(): FormData {
  const body = mockedPost.mock.calls.at(-1)?.[1];
  if (!(body instanceof FormData)) {
    throw new Error("Image API request did not include form data.");
  }
  return body;
}

const operationCases = [
  {
    name: "grayscale",
    path: "/process/grayscale",
    fields: {},
    run: () => processImage(sourceImage, "grayscale", {}),
  },
  {
    name: "resize",
    path: "/process/resize",
    fields: { width: "800", height: "600" },
    run: () => processImage(sourceImage, "resize", { width: 800, height: 600 }),
  },
  {
    name: "brightness",
    path: "/process/brightness",
    fields: { offset: "-20" },
    run: () => processImage(sourceImage, "brightness", { offset: -20 }),
  },
  {
    name: "contrast",
    path: "/process/contrast",
    fields: { factor: "1.5" },
    run: () => processImage(sourceImage, "contrast", { factor: 1.5 }),
  },
  {
    name: "average blur",
    path: "/process/blur/average",
    fields: { kernel_size: "5" },
    run: () => processImage(sourceImage, "blur/average", { kernel_size: 5 }),
  },
  {
    name: "Gaussian blur",
    path: "/process/blur/gaussian",
    fields: { kernel_size: "7", sigma: "1.5" },
    run: () =>
      processImage(sourceImage, "blur/gaussian", {
        kernel_size: 7,
        sigma: 1.5,
      }),
  },
  {
    name: "edge detection",
    path: "/process/edge-detection",
    fields: { low_threshold: "50", high_threshold: "100" },
    run: () =>
      processImage(sourceImage, "edge-detection", {
        low_threshold: 50,
        high_threshold: 100,
      }),
  },
  {
    name: "rotation",
    path: "/process/rotate",
    fields: { angle: "90" },
    run: () => processImage(sourceImage, "rotate", { angle: 90 }),
  },
  {
    name: "crop",
    path: "/process/crop",
    fields: { x: "2", y: "3", width: "100", height: "80" },
    run: () =>
      processImage(sourceImage, "crop", {
        x: 2,
        y: 3,
        width: 100,
        height: 80,
      }),
  },
];

describe("image API service", () => {
  it("uses the grayscale endpoint in the existing conversion helper", async () => {
    mockedPost.mockResolvedValue({
      data: resultImage,
      status: 200,
      statusText: "OK",
      headers: {},
      config: {},
    });

    await expect(
      convertToGrayscale(new File(["source"], "original.png", { type: "image/png" }))
    ).resolves.toBe(resultImage);
    expect(mockedPost).toHaveBeenCalledWith(
      "http://127.0.0.1:8000/api/v1/process/grayscale",
      expect.any(FormData),
      { responseType: "blob" }
    );
  });

  it.each(operationCases)(
    "sends the expected multipart request for $name",
    async ({ path, fields, run }) => {
      mockedPost.mockResolvedValue({
        data: resultImage,
        status: 200,
        statusText: "OK",
        headers: {},
        config: {},
      });

      await expect(run()).resolves.toBe(resultImage);

      expect(mockedPost).toHaveBeenCalledWith(
        `http://127.0.0.1:8000/api/v1${path}`,
        expect.any(FormData),
        { responseType: "blob" }
      );
      const body = getPostedFormData();
      expect(body.get("file")).toBeInstanceOf(File);
      expect((body.get("file") as File).name).toBe("processed.png");
      for (const [key, value] of Object.entries(fields)) {
        expect(body.get(key)).toBe(value);
      }
    }
  );

  it.each(["png", "jpg", "webp"] as const)(
    "sends export format %s and quality",
    async (format) => {
      mockedPost.mockResolvedValue({
        data: resultImage,
        status: 200,
        statusText: "OK",
        headers: {},
        config: {},
      });

      await expect(
        exportProcessedImage(sourceImage, format, 73)
      ).resolves.toBe(resultImage);

      expect(mockedPost).toHaveBeenCalledWith(
        "http://127.0.0.1:8000/api/v1/process/export",
        expect.any(FormData),
        { responseType: "blob" }
      );
      const body = getPostedFormData();
      expect(body.get("format")).toBe(format);
      expect(body.get("quality")).toBe("73");
    }
  );
});
