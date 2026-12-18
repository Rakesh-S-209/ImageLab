import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import {
  exportProcessedImage,
  processImage,
} from "./services/imageService";

vi.mock("./services/imageService", () => ({
  exportProcessedImage: vi.fn(),
  processImage: vi.fn(),
}));

const mockedProcessImage = vi.mocked(processImage);
const mockedExportImage = vi.mocked(exportProcessedImage);

function imageBlob(label: string): Blob {
  return new Blob([label], { type: "image/png" });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

async function uploadImage(type = "image/png") {
  await act(async () => {
    fireEvent.change(screen.getByLabelText("Upload an image"), {
      target: {
        files: [new File(["image"], `source.${type.split("/")[1]}`, { type })],
      },
    });
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function selectOperation(label: string) {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: label }));
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function advancePreviewTimer(milliseconds: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(milliseconds);
  });
}

const editorOperationCases = [
  {
    tool: "Grayscale",
    input: null,
    operation: "grayscale",
    parameters: {},
  },
  {
    tool: "Resize",
    input: { label: "Width", value: "320" },
    operation: "resize",
    parameters: { width: 320, height: 480 },
  },
  {
    tool: "Brightness",
    input: { label: "Brightness", value: "35" },
    operation: "brightness",
    parameters: { offset: 35 },
  },
  {
    tool: "Contrast",
    input: { label: "Contrast", value: "1.5" },
    operation: "contrast",
    parameters: { factor: 1.5 },
  },
  {
    tool: "Average blur",
    input: { label: "Kernel size", value: "5" },
    operation: "blur/average",
    parameters: { kernel_size: 5 },
  },
  {
    tool: "Gaussian blur",
    input: { label: "Sigma", value: "2.5" },
    operation: "blur/gaussian",
    parameters: { kernel_size: 3, sigma: 2.5 },
  },
  {
    tool: "Edge detection",
    input: { label: "Low threshold", value: "50" },
    operation: "edge-detection",
    parameters: { low_threshold: 50, high_threshold: 200 },
  },
  {
    tool: "Rotate",
    input: { label: "Angle", value: "45" },
    operation: "rotate",
    parameters: { angle: 45 },
  },
  {
    tool: "Crop",
    input: { label: "Width", value: "200" },
    operation: "crop",
    parameters: { x: 0, y: 0, width: 200, height: 480 },
  },
];

beforeEach(() => {
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  mockedProcessImage.mockReset();
  mockedProcessImage.mockImplementation(async () => imageBlob("processed"));
  mockedExportImage.mockReset();
  mockedExportImage.mockResolvedValue(imageBlob("exported"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("ImageLab editor", () => {
  it.each(editorOperationCases)(
    "connects the $tool controls to its processing endpoint",
    async ({ tool, input, operation, parameters }) => {
      vi.useFakeTimers();
      render(<App />);
      await uploadImage();
      await selectOperation(tool);

      if (input) {
        fireEvent.change(screen.getByLabelText(new RegExp(input.label)), {
          target: { value: input.value },
        });
        if (operation !== "rotate" && operation !== "edge-detection") {
          await advancePreviewTimer(200);
        }
      }

      expect(mockedProcessImage).toHaveBeenLastCalledWith(
        expect.anything(),
        operation,
        parameters
      );
    }
  );

  it("rejects unsupported uploads and accepts a valid image", async () => {
    render(<App />);

    await uploadImage("image/gif");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Choose a JPG, PNG, or WebP image."
    );

    await uploadImage();
    expect(await screen.findByText("Ready to edit")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("debounces live adjustments and ignores stale preview responses", async () => {
    vi.useFakeTimers();
    const staleResponse = deferred<Blob>();
    const currentResponse = deferred<Blob>();
    mockedProcessImage
      .mockReturnValueOnce(staleResponse.promise)
      .mockReturnValueOnce(currentResponse.promise);

    render(<App />);
    await uploadImage();
    await selectOperation("Brightness");

    fireEvent.change(screen.getByLabelText(/Brightness/), {
      target: { value: "30" },
    });
    await advancePreviewTimer(199);
    expect(mockedProcessImage).not.toHaveBeenCalled();

    await advancePreviewTimer(1);
    expect(mockedProcessImage).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText(/Brightness/), {
      target: { value: "75" },
    });
    await advancePreviewTimer(200);
    expect(mockedProcessImage).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Updating preview")).toBeInTheDocument();

    await act(async () => {
      currentResponse.resolve(imageBlob("newer"));
      await currentResponse.promise;
      await Promise.resolve();
      await Promise.resolve();
    });
    const preview = screen.getByAltText("Current edited image");
    const currentPreviewUrl = preview.getAttribute("src");
    expect(currentPreviewUrl).toBeTruthy();

    await act(async () => {
      staleResponse.resolve(imageBlob("older"));
      await staleResponse.promise;
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByAltText("Current edited image")).toHaveAttribute(
      "src",
      currentPreviewUrl
    );
    expect(screen.queryByText("Updating preview")).not.toBeInTheDocument();
  });

  it("restores history, branches after undo, and exports the selected snapshot", async () => {
    const grayscaleSnapshot = imageBlob("grayscale");
    const rotatedSnapshot = imageBlob("rotated");
    mockedProcessImage
      .mockResolvedValueOnce(grayscaleSnapshot)
      .mockResolvedValueOnce(rotatedSnapshot);
    render(<App />);
    await uploadImage();

    await selectOperation("Grayscale");
    await screen.findByAltText("Current edited image");
    fireEvent.click(screen.getByTitle("Restore Grayscale"));

    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    await waitFor(() => expect(mockedExportImage).toHaveBeenCalledTimes(1));
    expect(mockedExportImage).toHaveBeenCalledWith(
      grayscaleSnapshot,
      "png",
      90
    );

    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(screen.getByTitle("Restore Original image")).toHaveAttribute(
      "aria-current",
      "step"
    );
    fireEvent.keyDown(window, { key: "y", ctrlKey: true });
    expect(screen.getByTitle("Restore Grayscale")).toHaveAttribute(
      "aria-current",
      "step"
    );

    fireEvent.click(screen.getByTitle("Restore Original image"));
    await selectOperation("Rotate");
    await screen.findByTitle("Restore Rotate");
    expect(screen.queryByTitle("Restore Grayscale")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Redo" })).toBeDisabled();
  });

  it("surfaces API failures and revokes preview object URLs on unmount", async () => {
    vi.useFakeTimers();
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    mockedProcessImage.mockRejectedValue(new Error("backend unavailable"));
    const { unmount } = render(<App />);
    await uploadImage();
    await selectOperation("Brightness");

    fireEvent.change(screen.getByLabelText(/Brightness/), {
      target: { value: "20" },
    });
    await advancePreviewTimer(200);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not apply brightness."
    );

    const originalUrl = screen
      .getByAltText("Original image")
      .getAttribute("src");
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(originalUrl);
    expect(errorLog).toHaveBeenCalled();
  });

  it("surfaces export failures", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockedExportImage.mockRejectedValue(new Error("backend unavailable"));
    render(<App />);
    await uploadImage();

    fireEvent.click(screen.getByRole("button", { name: "Export" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not export the image."
    );
  });

  it("revokes replaced and unmounted preview object URLs", async () => {
    mockedProcessImage
      .mockResolvedValueOnce(imageBlob("first"))
      .mockResolvedValueOnce(imageBlob("second"));
    const { unmount } = render(<App />);
    await uploadImage();
    await selectOperation("Grayscale");

    const firstPreview = await screen.findByAltText("Current edited image");
    const firstPreviewUrl = firstPreview.getAttribute("src");
    await selectOperation("Rotate");
    await waitFor(() =>
      expect(screen.getByAltText("Current edited image")).not.toHaveAttribute(
        "src",
        firstPreviewUrl
      )
    );

    const currentPreviewUrl = screen
      .getByAltText("Current edited image")
      .getAttribute("src");
    const originalUrl = vi.mocked(URL.createObjectURL).mock.results[0]?.value;
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(firstPreviewUrl);

    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(originalUrl);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(currentPreviewUrl);
  });
});
