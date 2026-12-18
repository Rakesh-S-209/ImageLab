
import axios from "axios";

const DEFAULT_API_BASE_URL = "http://127.0.0.1:8000/api/v1";
const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL
).replace(/\/+$/, "");

export type ExportFormat = "png" | "jpg" | "webp";

export interface OperationParameters {
  grayscale: Record<string, never>;
  resize: { width: number; height: number };
  brightness: { offset: number };
  contrast: { factor: number };
  "blur/average": { kernel_size: number };
  "blur/gaussian": { kernel_size: number; sigma: number };
  "edge-detection": { low_threshold: number; high_threshold: number };
  rotate: { angle: number };
  crop: { x: number; y: number; width: number; height: number };
}

export type ProcessOperation = keyof OperationParameters;

const operationPaths: Record<ProcessOperation, string> = {
  grayscale: "/process/grayscale",
  resize: "/process/resize",
  brightness: "/process/brightness",
  contrast: "/process/contrast",
  "blur/average": "/process/blur/average",
  "blur/gaussian": "/process/blur/gaussian",
  "edge-detection": "/process/edge-detection",
  rotate: "/process/rotate",
  crop: "/process/crop",
};

export const processImage = async <Operation extends ProcessOperation>(
  image: Blob,
  operation: Operation,
  parameters: OperationParameters[Operation]
): Promise<Blob> => {
  const formData = new FormData();

  formData.append(
    "file",
    image,
    image instanceof File ? image.name : "processed.png"
  );
  Object.entries(parameters).forEach(([name, value]) => {
    formData.append(name, String(value));
  });

  const response = await axios.post(
    `${API_BASE_URL}${operationPaths[operation]}`,
    formData,
    {
      responseType: "blob",
    }
  );

  return response.data;
};

export const convertToGrayscale = (file: File): Promise<Blob> =>
  processImage(file, "grayscale", {});

export const exportProcessedImage = async (
  image: Blob,
  format: ExportFormat,
  quality: number
): Promise<Blob> => {
  const formData = new FormData();

  formData.append("file", image, "processed.png");
  formData.append("format", format);
  formData.append("quality", String(quality));

  const response = await axios.post(
    `${API_BASE_URL}/process/export`,
    formData,
    {
      responseType: "blob",
    }
  );

  return response.data;
};
