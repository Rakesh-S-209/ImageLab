import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent,
} from "react";
import {
  Aperture,
  Check,
  Contrast,
  Crop,
  Download,
  Expand,
  Image as ImageIcon,
  ImagePlus,
  LoaderCircle,
  Redo2,
  RotateCcw,
  RotateCw,
  ScanLine,
  SlidersHorizontal,
  Sun,
  Undo2,
  Upload,
  WandSparkles,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from "lucide-react";
import {
  exportProcessedImage,
  processImage,
  type ExportFormat,
  type ProcessOperation,
} from "./services/imageService";
import "./App.css";

type ImageDimensions = {
  width: number;
  height: number;
};

type OperationControls = {
  width: number;
  height: number;
  offset: number;
  factor: number;
  kernelSize: number;
  sigma: number;
  lowThreshold: number;
  highThreshold: number;
  angle: number;
  x: number;
  y: number;
  cropWidth: number;
  cropHeight: number;
};

type OperationRequest = {
  id: number;
  image: Blob;
  operation: ProcessOperation;
  controls: OperationControls;
  announce: boolean;
  groupId: number;
};

type HistoryEntry = {
  id: number;
  image: Blob;
  label: string;
  operation: ProcessOperation | null;
  controls: OperationControls;
  dimensions: ImageDimensions | null;
  groupId: number | null;
};

type CropSelection = {
  x: number;
  y: number;
  width: number;
  height: number;
};

type PanOffset = {
  x: number;
  y: number;
};

type PanDrag = {
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
};

type ToolMetadata = {
  label: string;
  description: string;
  Icon: LucideIcon;
};

const initialControls: OperationControls = {
  width: 0,
  height: 0,
  offset: 0,
  factor: 1,
  kernelSize: 3,
  sigma: 0,
  lowThreshold: 100,
  highThreshold: 200,
  angle: 0,
  x: 0,
  y: 0,
  cropWidth: 0,
  cropHeight: 0,
};

const operationMetadata: Record<ProcessOperation, ToolMetadata> = {
  resize: {
    label: "Resize",
    description: "Set an exact output width and height.",
    Icon: Expand,
  },
  brightness: {
    label: "Brightness",
    description: "Lighten or darken the current image.",
    Icon: Sun,
  },
  contrast: {
    label: "Contrast",
    description: "Control the separation between dark and light tones.",
    Icon: Contrast,
  },
  "blur/average": {
    label: "Average blur",
    description: "Soften the image with a neighborhood average.",
    Icon: Aperture,
  },
  "blur/gaussian": {
    label: "Gaussian blur",
    description: "Apply a smooth Gaussian blur.",
    Icon: WandSparkles,
  },
  "edge-detection": {
    label: "Edge detection",
    description: "Highlight image contours with Canny detection.",
    Icon: ScanLine,
  },
  rotate: {
    label: "Rotate",
    description: "Rotate the image while keeping the full canvas.",
    Icon: RotateCw,
  },
  crop: {
    label: "Crop",
    description: "Keep a rectangular region of the current image.",
    Icon: Crop,
  },
  grayscale: {
    label: "Grayscale",
    description: "Convert the current image to black and white.",
    Icon: ImageIcon,
  },
};

const toolGroups: { label: string; operations: ProcessOperation[] }[] = [
  { label: "Transform", operations: ["resize", "rotate", "crop"] },
  { label: "Adjust", operations: ["brightness", "contrast"] },
  {
    label: "Effects",
    operations: [
      "blur/average",
      "blur/gaussian",
      "edge-detection",
      "grayscale",
    ],
  },
];

function readImageDimensions(image: Blob): Promise<ImageDimensions> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(image);
    const preview = new window.Image();

    preview.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: preview.naturalWidth, height: preview.naturalHeight });
    };
    preview.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("The image could not be decoded."));
    };
    preview.src = url;
  });
}

function applyOperation(
  image: Blob,
  operation: ProcessOperation,
  controls: OperationControls
): Promise<Blob> {
  switch (operation) {
    case "resize":
      return processImage(image, operation, {
        width: controls.width,
        height: controls.height,
      });
    case "brightness":
      return processImage(image, operation, { offset: controls.offset });
    case "contrast":
      return processImage(image, operation, { factor: controls.factor });
    case "blur/average":
      return processImage(image, operation, {
        kernel_size: controls.kernelSize,
      });
    case "blur/gaussian":
      return processImage(image, operation, {
        kernel_size: controls.kernelSize,
        sigma: controls.sigma,
      });
    case "edge-detection":
      return processImage(image, operation, {
        low_threshold: controls.lowThreshold,
        high_threshold: controls.highThreshold,
      });
    case "rotate":
      return processImage(image, operation, { angle: controls.angle });
    case "crop":
      return processImage(image, operation, {
        x: controls.x,
        y: controls.y,
        width: controls.cropWidth,
        height: controls.cropHeight,
      });
    case "grayscale":
      return processImage(image, operation, {});
    default: {
      const exhaustiveCheck: never = operation;
      throw new Error(`Unsupported operation: ${exhaustiveCheck}`);
    }
  }
}

function getValidationMessage(
  operation: ProcessOperation,
  controls: OperationControls,
  dimensions: ImageDimensions | null
): string | null {
  if (operation === "resize") {
    if (
      !Number.isInteger(controls.width) ||
      !Number.isInteger(controls.height) ||
      controls.width < 1 ||
      controls.height < 1 ||
      controls.width > 8192 ||
      controls.height > 8192
    ) {
      return "Enter valid width and height values between 1 and 8,192.";
    }
    if (controls.width * controls.height > 40_000_000) {
      return "The resized image cannot exceed 40 million pixels.";
    }
  }
  if (operation === "crop") {
    if (!dimensions) return "Wait for the image dimensions to load.";
    if (
      !Number.isInteger(controls.x) ||
      !Number.isInteger(controls.y) ||
      !Number.isInteger(controls.cropWidth) ||
      !Number.isInteger(controls.cropHeight) ||
      controls.x < 0 ||
      controls.y < 0 ||
      controls.cropWidth < 1 ||
      controls.cropHeight < 1 ||
      controls.x + controls.cropWidth > dimensions.width ||
      controls.y + controls.cropHeight > dimensions.height
    ) {
      return "The crop region must fit inside the current image.";
    }
  }
  if (
    (operation === "blur/average" || operation === "blur/gaussian") &&
    (!Number.isInteger(controls.kernelSize) ||
      controls.kernelSize < 3 ||
      controls.kernelSize > 99 ||
      controls.kernelSize % 2 === 0)
  ) {
    return "Blur kernel size must be an odd number between 3 and 99.";
  }
  if (
    operation === "brightness" &&
    (!Number.isInteger(controls.offset) ||
      controls.offset < -255 ||
      controls.offset > 255)
  ) {
    return "Brightness must be between -255 and 255.";
  }
  if (
    operation === "contrast" &&
    (!Number.isFinite(controls.factor) ||
      controls.factor < 0 ||
      controls.factor > 3)
  ) {
    return "Contrast must be between 0 and 3.";
  }
  if (
    operation === "blur/gaussian" &&
    (!Number.isFinite(controls.sigma) ||
      controls.sigma < 0 ||
      controls.sigma > 100)
  ) {
    return "Gaussian sigma must be between 0 and 100.";
  }
  if (
    operation === "edge-detection" &&
    (!Number.isInteger(controls.lowThreshold) ||
      !Number.isInteger(controls.highThreshold) ||
      controls.lowThreshold < 0 ||
      controls.lowThreshold > 254 ||
      controls.lowThreshold >= controls.highThreshold ||
      controls.highThreshold < 1 ||
      controls.highThreshold > 255)
  ) {
    return "The high edge threshold must be greater than the low threshold.";
  }
  if (
    operation === "rotate" &&
    (!Number.isFinite(controls.angle) ||
      controls.angle < -360 ||
      controls.angle > 360)
  ) {
    return "Rotation must be between -360 and 360 degrees.";
  }
  return null;
}

type NumberFieldProps = {
  id: string;
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  onChange: (value: number) => void;
};

function NumberField({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  suffix,
  onChange,
}: NumberFieldProps) {
  return (
    <label className="control-field" htmlFor={id}>
      <span className="control-label">{label}</span>
      <span className="number-input-wrap">
        <input
          id={id}
          type="number"
          value={value}
          min={min}
          max={max}
          step={step}
          required
          onChange={(event) => {
            const nextValue = event.currentTarget.valueAsNumber;
            onChange(Number.isNaN(nextValue) ? 0 : nextValue);
          }}
        />
        {suffix && <span className="input-suffix">{suffix}</span>}
      </span>
    </label>
  );
}

type SliderFieldProps = {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  displayValue: string;
  onChange: (value: number) => void;
};

function SliderField({
  id,
  label,
  value,
  min,
  max,
  step,
  displayValue,
  onChange,
}: SliderFieldProps) {
  return (
    <label className="control-field slider-field" htmlFor={id}>
      <span className="slider-heading">
        <span className="control-label">{label}</span>
        <span className="slider-value">{displayValue}</span>
      </span>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.currentTarget.value))}
      />
      <span className="slider-limits">
        <span>{min}</span>
        <span>{max}</span>
      </span>
    </label>
  );
}

function App() {
  const [file, setFile] = useState<File | null>(null);
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [processedUrl, setProcessedUrl] = useState<string | null>(null);
  const [processedImage, setProcessedImage] = useState<Blob | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [originalDimensions, setOriginalDimensions] =
    useState<ImageDimensions | null>(null);
  const [currentDimensions, setCurrentDimensions] =
    useState<ImageDimensions | null>(null);
  const [operationDimensions, setOperationDimensions] =
    useState<ImageDimensions | null>(null);
  const [cropSelection, setCropSelection] = useState<CropSelection | null>(null);
  const [activeOperation, setActiveOperation] =
    useState<ProcessOperation>("grayscale");
  const [controls, setControls] = useState(initialControls);
  const [viewMode, setViewMode] = useState<
    "current" | "original" | "compare"
  >("current");
  const [comparePosition, setComparePosition] = useState(50);
  const [zoom, setZoom] = useState(1);
  const [panOffset, setPanOffset] = useState<PanOffset>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [exportFormat, setExportFormat] = useState<ExportFormat>("png");
  const [quality, setQuality] = useState(90);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const uploadInputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<File | null>(null);
  const originalUrlRef = useRef<string | null>(null);
  const processedUrlRef = useRef<string | null>(null);
  const currentImageRef = useRef<Blob | null>(null);
  const operationBaseRef = useRef<Blob | null>(null);
  const historyRef = useRef<HistoryEntry[]>([]);
  const historyIndexRef = useRef(-1);
  const historyEntryIdRef = useRef(0);
  const historyGroupIdRef = useRef(0);
  const historyActionsRef = useRef({ undo: () => {}, redo: () => {} });
  const currentDimensionsRef = useRef<ImageDimensions | null>(null);
  const operationDimensionsRef = useRef<ImageDimensions | null>(null);
  const requestIdRef = useRef(0);
  const debounceTimerRef = useRef<number | null>(null);
  const pendingRequestRef = useRef<OperationRequest | null>(null);
  const inFlightRequestRef = useRef<Promise<void> | null>(null);
  const selectionVersionRef = useRef(0);
  const cropFrameRef = useRef<HTMLDivElement>(null);
  const cropDragRef = useRef<{ x: number; y: number } | null>(null);
  const panRef = useRef<PanOffset>({ x: 0, y: 0 });
  const panDragRef = useRef<PanDrag | null>(null);
  const comparisonDragRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (originalUrlRef.current) {
        URL.revokeObjectURL(originalUrlRef.current);
      }
      if (processedUrlRef.current) {
        URL.revokeObjectURL(processedUrlRef.current);
      }
    },
    []
  );

  const invalidatePendingPreview = useCallback(() => {
    requestIdRef.current += 1;
    pendingRequestRef.current = null;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    inFlightRequestRef.current = null;
    setIsProcessing(false);
  }, []);

  const replaceProcessedImage = useCallback((image: Blob) => {
    if (processedUrlRef.current) {
      URL.revokeObjectURL(processedUrlRef.current);
    }

    const url = URL.createObjectURL(image);
    processedUrlRef.current = url;
    currentImageRef.current = image;
    setProcessedUrl(url);
    setProcessedImage(image);
  }, []);

  const writeHistory = useCallback((entries: HistoryEntry[], index: number) => {
    historyRef.current = entries;
    historyIndexRef.current = index;
    setHistory(entries);
    setHistoryIndex(index);
  }, []);

  const appendHistoryEntry = useCallback((entry: HistoryEntry) => {
    const entries = historyRef.current;
    const index = historyIndexRef.current;
    const branch = entries.slice(0, index + 1);
    const selected = branch[branch.length - 1];

    if (selected?.groupId === entry.groupId && index === entries.length - 1) {
      branch[branch.length - 1] = entry;
      writeHistory(branch, branch.length - 1);
      return;
    }

    branch.push(entry);
    writeHistory(branch, branch.length - 1);
  }, [writeHistory]);

  const selectHistoryEntry = useCallback((index: number) => {
    const entry = historyRef.current[index];
    if (!entry || index === historyIndexRef.current) return;

    invalidatePendingPreview();
    historyIndexRef.current = index;
    setHistoryIndex(index);
    currentImageRef.current = entry.image;
    operationBaseRef.current = entry.image;
    currentDimensionsRef.current = entry.dimensions;
    operationDimensionsRef.current = entry.dimensions;
    setCurrentDimensions(entry.dimensions);
    setOperationDimensions(entry.dimensions);
    setCropSelection(null);
    setViewMode("current");
    setError("");
    setNotice("");
    historyGroupIdRef.current += 1;

    if (entry.operation) {
      setActiveOperation(entry.operation);
    }
    setControls(entry.controls);

    if (index === 0) {
      if (processedUrlRef.current) {
        URL.revokeObjectURL(processedUrlRef.current);
        processedUrlRef.current = null;
      }
      setProcessedUrl(null);
      setProcessedImage(null);
    } else {
      replaceProcessedImage(entry.image);
    }
  }, [invalidatePendingPreview, replaceProcessedImage]);

  const undo = useCallback(() => {
    if (historyIndexRef.current > 0) {
      selectHistoryEntry(historyIndexRef.current - 1);
    }
  }, [selectHistoryEntry]);

  const redo = useCallback(() => {
    if (historyIndexRef.current < historyRef.current.length - 1) {
      selectHistoryEntry(historyIndexRef.current + 1);
    }
  }, [selectHistoryEntry]);

  const updatePanOffset = (offset: PanOffset) => {
    panRef.current = offset;
    setPanOffset(offset);
  };

  const adjustZoom = (change: number) => {
    const nextZoom = Math.min(3, Math.max(0.5, zoom + change));
    setZoom(nextZoom);
    if (nextZoom === 1) {
      updatePanOffset({ x: 0, y: 0 });
    }
  };

  const setZoomToFit = () => {
    setZoom(1);
    updatePanOffset({ x: 0, y: 0 });
  };

  const handlePanPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1 || activeOperation === "crop" || event.button !== 0) return;
    if (
      !(event.target instanceof HTMLElement) ||
      !event.target.closest(".workspace-image, .comparison-view") ||
      event.target.closest("button, input, select")
    ) {
      return;
    }

    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    panDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: panRef.current.x,
      originY: panRef.current.y,
    };
    setIsPanning(true);
  };

  const handlePanPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = panDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    updatePanOffset({
      x: drag.originX + event.clientX - drag.startX,
      y: drag.originY + event.clientY - drag.startY,
    });
  };

  const finishPan = (event: PointerEvent<HTMLDivElement>) => {
    if (panDragRef.current?.pointerId !== event.pointerId) return;
    panDragRef.current = null;
    setIsPanning(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const setComparisonFromPointer = (
    event: PointerEvent<HTMLDivElement>
  ) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    if (bounds.width === 0) return;
    const position = ((event.clientX - bounds.left) / bounds.width) * 100;
    setComparePosition(Math.round(Math.min(100, Math.max(0, position))));
  };

  const handleComparisonPointerDown = (
    event: PointerEvent<HTMLDivElement>
  ) => {
    const onDivider =
      event.target instanceof HTMLElement &&
      event.target.closest(".comparison-divider");
    if (zoom > 1 && !onDivider) return;

    event.preventDefault();
    event.stopPropagation();
    comparisonDragRef.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    setComparisonFromPointer(event);
  };

  const handleComparisonPointerMove = (
    event: PointerEvent<HTMLDivElement>
  ) => {
    if (comparisonDragRef.current !== event.pointerId) return;
    setComparisonFromPointer(event);
  };

  const finishComparisonDrag = (
    event: PointerEvent<HTMLDivElement>
  ) => {
    if (comparisonDragRef.current !== event.pointerId) return;
    comparisonDragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleComparisonKeyDown = (
    event: ReactKeyboardEvent<HTMLDivElement>
  ) => {
    const increments: Record<string, number> = {
      ArrowLeft: -1,
      ArrowDown: -1,
      ArrowRight: 1,
      ArrowUp: 1,
      PageDown: -10,
      PageUp: 10,
    };
    if (event.key === "Home") {
      event.preventDefault();
      setComparePosition(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setComparePosition(100);
    } else if (increments[event.key]) {
      event.preventDefault();
      setComparePosition((position) =>
        Math.min(100, Math.max(0, position + increments[event.key]))
      );
    }
  };

  const runOperationRequest = async (request: OperationRequest) => {
    try {
      const result = await applyOperation(
        request.image,
        request.operation,
        request.controls
      );
      if (request.id !== requestIdRef.current) return;

      const dimensions = await readImageDimensions(result);
      if (request.id !== requestIdRef.current) return;

      replaceProcessedImage(result);
      currentDimensionsRef.current = dimensions;
      setCurrentDimensions(dimensions);
      setViewMode("current");

      let historyControls = request.controls;
      if (
        request.operation === "resize" ||
        request.operation === "rotate" ||
        request.operation === "crop"
      ) {
        historyControls = {
          ...request.controls,
          width: dimensions.width,
          height: dimensions.height,
          x: 0,
          y: 0,
          cropWidth: dimensions.width,
          cropHeight: dimensions.height,
        };
        setControls((current) => ({
          ...current,
          ...historyControls,
        }));
      }

      appendHistoryEntry({
        id: ++historyEntryIdRef.current,
        image: result,
        label: operationMetadata[request.operation].label,
        operation: request.operation,
        controls: historyControls,
        dimensions,
        groupId: request.groupId,
      });

      if (request.operation === "crop") {
        operationBaseRef.current = result;
        operationDimensionsRef.current = dimensions;
        setOperationDimensions(dimensions);
        setCropSelection(null);
      }
      if (request.announce) {
        setNotice(`${operationMetadata[request.operation].label} applied.`);
      }
    } catch (processingError) {
      if (request.id === requestIdRef.current) {
        console.error("Image operation failed:", processingError);
        setError(
          `Could not apply ${operationMetadata[request.operation].label.toLowerCase()}. Check the settings and backend connection.`
        );
      }
    } finally {
      if (request.id === requestIdRef.current) {
        setIsProcessing(false);
      }
    }
  };

  const scheduleOperation = (
    image: Blob,
    operation: ProcessOperation,
    nextControls: OperationControls,
    delay: number,
    announce = false,
    groupId = historyGroupIdRef.current
  ) => {
    requestIdRef.current += 1;
    const request: OperationRequest = {
      id: requestIdRef.current,
      image,
      operation,
      controls: nextControls,
      announce,
      groupId,
    };
    pendingRequestRef.current = request;
    setIsProcessing(true);
    setError("");
    setNotice("");

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }

    const execute = () => {
      if (pendingRequestRef.current?.id !== request.id) return;
      pendingRequestRef.current = null;
      debounceTimerRef.current = null;
      const pending = runOperationRequest(request);
      inFlightRequestRef.current = pending;
    };

    if (delay === 0) {
      execute();
    } else {
      debounceTimerRef.current = window.setTimeout(execute, delay);
    }
  };

  const flushPendingPreview = async () => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
      const pendingRequest = pendingRequestRef.current;
      pendingRequestRef.current = null;
      if (pendingRequest) {
        const pending = runOperationRequest(pendingRequest);
        inFlightRequestRef.current = pending;
        await pending;
        return;
      }
    }
    if (inFlightRequestRef.current) {
      await inFlightRequestRef.current;
    }
  };

  const updateControl = <Key extends keyof OperationControls>(
    key: Key,
    value: number
  ) => {
    const nextControls = { ...controls, [key]: value };
    setControls(nextControls);
    setError("");
    setNotice("");

    if (activeOperation === "crop") {
      setCropSelection({
        x: nextControls.x,
        y: nextControls.y,
        width: nextControls.cropWidth,
        height: nextControls.cropHeight,
      });
    }

    const validationMessage = getValidationMessage(
      activeOperation,
      nextControls,
      operationDimensionsRef.current
    );
    if (validationMessage) {
      invalidatePendingPreview();
      setError(validationMessage);
      return;
    }

    const baseImage = operationBaseRef.current;
    if (!baseImage) return;

    const delay =
      activeOperation === "rotate" || activeOperation === "edge-detection"
        ? 0
        : 200;
    scheduleOperation(
      baseImage,
      activeOperation,
      nextControls,
      delay,
      false
    );
  };

  const handleSelectOperation = async (operation: ProcessOperation) => {
    const selectionVersion = ++selectionVersionRef.current;
    const alreadySelected = operation === activeOperation;
    const immediateOperation =
      operation === "rotate" ||
      operation === "grayscale" ||
      operation === "edge-detection";
    if (alreadySelected && (processedImage || !immediateOperation)) {
      return;
    }

    await flushPendingPreview();
    if (selectionVersion !== selectionVersionRef.current) return;
    historyGroupIdRef.current += 1;

    const image = currentImageRef.current ?? fileRef.current;
    const dimensions =
      currentDimensionsRef.current ?? originalDimensions;
    operationBaseRef.current = image;
    operationDimensionsRef.current = dimensions;
    setOperationDimensions(dimensions);
    setActiveOperation(operation);
    setError("");
    setNotice("");
    setCropSelection(null);
    if (image) setViewMode("current");

    let nextControls = controls;
    if (
      dimensions &&
      (operation === "resize" || operation === "crop")
    ) {
      nextControls = {
        ...controls,
        width: dimensions.width,
        height: dimensions.height,
        x: 0,
        y: 0,
        cropWidth: dimensions.width,
        cropHeight: dimensions.height,
      };
      setControls(nextControls);
    }

    if (
      image &&
      (operation === "rotate" ||
        operation === "grayscale" ||
        operation === "edge-detection")
    ) {
      scheduleOperation(image, operation, nextControls, 0, true);
    }
  };

  const handleCropPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const frame = cropFrameRef.current;
    const dimensions = operationDimensionsRef.current;
    if (activeOperation !== "crop" || !frame || !dimensions) return;

    const bounds = frame.getBoundingClientRect();
    const imageX = ((event.clientX - bounds.left) / bounds.width) * dimensions.width;
    const imageY = ((event.clientY - bounds.top) / bounds.height) * dimensions.height;
    if (
      imageX < 0 ||
      imageY < 0 ||
      imageX > dimensions.width ||
      imageY > dimensions.height
    ) {
      return;
    }

    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    cropDragRef.current = {
      x: Math.min(dimensions.width - 1, Math.floor(imageX)),
      y: Math.min(dimensions.height - 1, Math.floor(imageY)),
    };
    setCropSelection({
      x: Math.min(dimensions.width - 1, Math.floor(imageX)),
      y: Math.min(dimensions.height - 1, Math.floor(imageY)),
      width: 1,
      height: 1,
    });
  };

  const handleCropPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = cropDragRef.current;
    const frame = cropFrameRef.current;
    const dimensions = operationDimensionsRef.current;
    if (!start || !frame || !dimensions) return;

    const bounds = frame.getBoundingClientRect();
    const imageX = Math.max(
      0,
      Math.min(
        dimensions.width,
        ((event.clientX - bounds.left) / bounds.width) * dimensions.width
      )
    );
    const imageY = Math.max(
      0,
      Math.min(
        dimensions.height,
        ((event.clientY - bounds.top) / bounds.height) * dimensions.height
      )
    );
    const x = Math.min(start.x, imageX);
    const y = Math.min(start.y, imageY);
    const right = Math.max(start.x, imageX);
    const bottom = Math.max(start.y, imageY);
    const left = Math.min(dimensions.width - 1, Math.floor(x));
    const top = Math.min(dimensions.height - 1, Math.floor(y));

    setCropSelection({
      x: left,
      y: top,
      width: Math.max(1, Math.ceil(right) - left),
      height: Math.max(1, Math.ceil(bottom) - top),
    });
  };

  const handleCropPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const start = cropDragRef.current;
    const frame = cropFrameRef.current;
    const dimensions = operationDimensionsRef.current;
    const baseImage = operationBaseRef.current;
    if (!start || !frame || !dimensions || !baseImage) return;

    const bounds = frame.getBoundingClientRect();
    const imageX = Math.max(
      0,
      Math.min(
        dimensions.width,
        ((event.clientX - bounds.left) / bounds.width) * dimensions.width
      )
    );
    const imageY = Math.max(
      0,
      Math.min(
        dimensions.height,
        ((event.clientY - bounds.top) / bounds.height) * dimensions.height
      )
    );
    const left = Math.min(start.x, imageX);
    const top = Math.min(start.y, imageY);
    const cropX = Math.min(dimensions.width - 1, Math.floor(left));
    const cropY = Math.min(dimensions.height - 1, Math.floor(top));
    const cropWidth = Math.max(1, Math.ceil(Math.max(start.x, imageX)) - cropX);
    const cropHeight = Math.max(1, Math.ceil(Math.max(start.y, imageY)) - cropY);
    cropDragRef.current = null;

    const nextControls = {
      ...controls,
      x: cropX,
      y: cropY,
      cropWidth,
      cropHeight,
    };
    setControls(nextControls);
    setCropSelection({ x: cropX, y: cropY, width: cropWidth, height: cropHeight });
    scheduleOperation(baseImage, "crop", nextControls, 0, true);
  };

  const handleUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const selectedFile = event.currentTarget.files?.[0];
    if (!selectedFile) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(selectedFile.type)) {
      setError("Choose a JPG, PNG, or WebP image.");
      event.currentTarget.value = "";
      return;
    }
    if (selectedFile.size > 10 * 1024 * 1024) {
      setError("Images must be smaller than 10 MB.");
      event.currentTarget.value = "";
      return;
    }

    invalidatePendingPreview();
    historyGroupIdRef.current += 1;
    fileRef.current = selectedFile;
    currentImageRef.current = selectedFile;
    operationBaseRef.current = selectedFile;
    currentDimensionsRef.current = null;
    operationDimensionsRef.current = null;
    setFile(selectedFile);
    setError("");
    setNotice("");
    setViewMode("current");
    setZoom(1);
    updatePanOffset({ x: 0, y: 0 });
    panDragRef.current = null;
    setIsPanning(false);
    setCurrentDimensions(null);
    setOriginalDimensions(null);
    setOperationDimensions(null);
    setCropSelection(null);
    setControls(initialControls);
    writeHistory(
      [
        {
          id: ++historyEntryIdRef.current,
          image: selectedFile,
          label: "Original image",
          operation: null,
          controls: initialControls,
          dimensions: null,
          groupId: null,
        },
      ],
      0
    );

    if (originalUrlRef.current) {
      URL.revokeObjectURL(originalUrlRef.current);
    }
    if (processedUrlRef.current) {
      URL.revokeObjectURL(processedUrlRef.current);
      processedUrlRef.current = null;
    }

    const nextOriginalUrl = URL.createObjectURL(selectedFile);
    originalUrlRef.current = nextOriginalUrl;
    setOriginalUrl(nextOriginalUrl);
    setProcessedUrl(null);
    setProcessedImage(null);

    void readImageDimensions(selectedFile)
      .then((dimensions) => {
        if (fileRef.current !== selectedFile) return;
        const entries = historyRef.current;
        if (entries[0]?.image === selectedFile) {
          const nextEntries = [...entries];
          nextEntries[0] = { ...nextEntries[0], dimensions };
          writeHistory(nextEntries, historyIndexRef.current);
        }
        setOriginalDimensions(dimensions);
        if (historyIndexRef.current === 0) {
          setCurrentDimensions(dimensions);
          currentDimensionsRef.current = dimensions;
          operationDimensionsRef.current = dimensions;
          setOperationDimensions(dimensions);
          setControls((current) => ({
            ...current,
            width: dimensions.width,
            height: dimensions.height,
            cropWidth: dimensions.width,
            cropHeight: dimensions.height,
          }));
        } else {
          const selectedDimensions = currentDimensionsRef.current ?? dimensions;
          operationDimensionsRef.current = selectedDimensions;
          setOperationDimensions(selectedDimensions);
        }
      })
      .catch(() => {
        if (fileRef.current === selectedFile) {
          setError("This image could not be decoded. Try another image.");
        }
      });

    event.currentTarget.value = "";
  };

  const handleReset = () => {
    if (!fileRef.current) return;
    selectHistoryEntry(0);
    setZoomToFit();
    setNotice("Restored the original image.");
  };

  const handleClear = () => {
    invalidatePendingPreview();
    historyGroupIdRef.current += 1;
    fileRef.current = null;
    currentImageRef.current = null;
    operationBaseRef.current = null;
    currentDimensionsRef.current = null;
    operationDimensionsRef.current = null;
    cropDragRef.current = null;
    panDragRef.current = null;
    setIsPanning(false);
    setZoom(1);
    updatePanOffset({ x: 0, y: 0 });
    writeHistory([], -1);
    if (originalUrlRef.current) {
      URL.revokeObjectURL(originalUrlRef.current);
      originalUrlRef.current = null;
    }
    if (processedUrlRef.current) {
      URL.revokeObjectURL(processedUrlRef.current);
      processedUrlRef.current = null;
    }
    setFile(null);
    setOriginalUrl(null);
    setProcessedUrl(null);
    setProcessedImage(null);
    setOriginalDimensions(null);
    setCurrentDimensions(null);
    setOperationDimensions(null);
    setCropSelection(null);
    setError("");
    setNotice("");
    if (uploadInputRef.current) {
      uploadInputRef.current.value = "";
    }
  };

  const handleExport = async () => {
    const imageToExport =
      historyRef.current[historyIndexRef.current]?.image ?? file;
    if (!imageToExport || isExporting || isProcessing) return;

    setIsExporting(true);
    setError("");
    setNotice("");
    try {
      const result = await exportProcessedImage(
        imageToExport,
        exportFormat,
        quality
      );
      const downloadUrl = URL.createObjectURL(result);
      const link = document.createElement("a");
      const baseName = file?.name.replace(/\.[^.]+$/, "") || "imagelab-image";
      link.href = downloadUrl;
      link.download = `${baseName}-edited.${exportFormat}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
      setNotice(`${exportFormat.toUpperCase()} export ready.`);
    } catch (exportError) {
      console.error("Image export failed:", exportError);
      setError("Could not export the image. Check that the backend is available.");
    } finally {
      setIsExporting(false);
    }
  };

  useEffect(() => {
    historyActionsRef.current = { undo, redo };
  }, [redo, undo]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      if (
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable ||
          event.target.closest(
            'input:not([type="range"]), textarea, select'
          ))
      ) {
        return;
      }

      const key = event.key.toLowerCase();
      if (key === "z") {
        event.preventDefault();
        historyActionsRef.current.undo();
      } else if (key === "y") {
        event.preventDefault();
        historyActionsRef.current.redo();
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, []);

  const openFilePicker = () => uploadInputRef.current?.click();
  const previewUrl =
    viewMode === "original" ? originalUrl : processedUrl ?? originalUrl;
  const previewDimensions =
    viewMode === "original"
      ? originalDimensions
      : currentDimensions ?? originalDimensions;
  const SelectedIcon = operationMetadata[activeOperation].Icon;
  const canUndo = historyIndex > 0;
  const canRedo = historyIndex < history.length - 1;
  const imageTransform = `translate(${panOffset.x}px, ${panOffset.y}px) scale(${zoom})`;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark">
            <ImageIcon size={19} strokeWidth={2.2} />
          </div>
          <div>
            <div className="brand-name">
              ImageLab<span>.</span>
            </div>
            <div className="brand-caption">IMAGE WORKSPACE</div>
          </div>
        </div>

        <div className="topbar-file">
          <span className="topbar-divider" />
          <span className="file-name" title={file?.name ?? "No image selected"}>
            {file?.name ?? "Untitled workspace"}
          </span>
          {file && <span className="local-badge">LOCAL</span>}
        </div>

        <div className="topbar-actions">
          <input
            ref={uploadInputRef}
            className="visually-hidden"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            aria-label="Upload an image"
            onChange={handleUpload}
          />
          <button
            className="button button-secondary upload-button"
            type="button"
            onClick={openFilePicker}
            disabled={isProcessing || isExporting}
          >
            <Upload size={16} />
            <span>{file ? "Replace image" : "Upload image"}</span>
          </button>

          <div className="export-settings">
            <label className="visually-hidden" htmlFor="export-format">
              Export format
            </label>
            <select
              id="export-format"
              className="format-select"
              value={exportFormat}
              onChange={(event) => {
                const nextFormat = event.currentTarget.value;
                if (
                  nextFormat === "png" ||
                  nextFormat === "jpg" ||
                  nextFormat === "webp"
                ) {
                  setExportFormat(nextFormat);
                }
              }}
            >
              <option value="png">PNG</option>
              <option value="jpg">JPG</option>
              <option value="webp">WebP</option>
            </select>
            {exportFormat !== "png" && (
              <label className="quality-control" htmlFor="export-quality">
                <span>Quality</span>
                <input
                  id="export-quality"
                  type="range"
                  min="10"
                  max="100"
                  value={quality}
                  onChange={(event) => setQuality(Number(event.currentTarget.value))}
                  aria-label={`Export quality ${quality}%`}
                />
                <strong>{quality}%</strong>
              </label>
            )}
          </div>

          <button
            className="button button-primary export-button"
            type="button"
            onClick={handleExport}
            disabled={!file || isProcessing || isExporting}
          >
            {isExporting ? (
              <LoaderCircle className="spin" size={16} />
            ) : (
              <Download size={16} />
            )}
            <span>{isExporting ? "Exporting" : "Export"}</span>
          </button>
        </div>
      </header>

      <main className="editor-layout">
        <aside className="tool-sidebar" aria-label="Image operations">
          <div className="sidebar-heading">
            <SlidersHorizontal size={15} />
            <span>TOOLS</span>
          </div>
          <nav className="tool-navigation">
            {toolGroups.map((group) => (
              <div className="tool-group" key={group.label}>
                <div className="tool-group-label">{group.label}</div>
                {group.operations.map((operation) => {
                  const { Icon, label } = operationMetadata[operation];
                  return (
                    <button
                      className={`tool-button ${
                        activeOperation === operation ? "is-active" : ""
                      }`}
                      type="button"
                      key={operation}
                      aria-pressed={activeOperation === operation}
                      onClick={() => void handleSelectOperation(operation)}
                    >
                      <Icon size={17} strokeWidth={1.8} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
          {file && (
            <div className="sidebar-file-card">
              <div className="sidebar-file-icon">
                <ImageIcon size={17} />
              </div>
              <div className="sidebar-file-copy">
                <strong>Source image</strong>
                <span>{file.name}</span>
              </div>
            </div>
          )}
        </aside>

        <section className="workspace">
          <div className="workspace-heading">
            <div>
              <div className="eyebrow">CANVAS</div>
              <h1>{file ? "Image workspace" : "A clearer way to create"}</h1>
              <p>
                {file
                  ? "Your edits are applied to the current image."
                  : "Upload an image to start editing."}
              </p>
            </div>
            {file && (
              <div className="workspace-heading-actions">
                <button
                  type="button"
                  className="clear-image-button"
                  onClick={handleClear}
                  disabled={isProcessing || isExporting}
                >
                  Clear image
                </button>
                {processedImage && (
                  <div
                    className="preview-switch"
                    role="group"
                    aria-label="Preview mode"
                  >
                    <button
                      type="button"
                      className={viewMode === "original" ? "selected" : ""}
                      aria-pressed={viewMode === "original"}
                      onClick={() => setViewMode("original")}
                    >
                      Original
                    </button>
                    <button
                      type="button"
                      className={viewMode === "current" ? "selected" : ""}
                      aria-pressed={viewMode === "current"}
                      onClick={() => setViewMode("current")}
                    >
                      Edited
                    </button>
                    {historyIndex > 0 && (
                      <button
                        type="button"
                        className={viewMode === "compare" ? "selected" : ""}
                        aria-pressed={viewMode === "compare"}
                        onClick={() => setViewMode("compare")}
                      >
                        Compare
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {(error || notice) && (
            <div
              className={`status-message ${error ? "status-error" : "status-success"}`}
              role={error ? "alert" : "status"}
            >
              {error ? <span className="status-dot" /> : <Check size={15} />}
              <span>{error || notice}</span>
              {error && (
                <button
                  type="button"
                  className="dismiss-message"
                  onClick={() => setError("")}
                  aria-label="Dismiss error"
                >
                  ×
                </button>
              )}
            </div>
          )}

          <div className={`canvas-frame ${file ? "has-image" : "is-empty"}`}>
            <div className="canvas-toolbar">
              <div className="canvas-state">
                <span className={`state-indicator ${processedImage ? "edited" : ""}`} />
                {viewMode === "compare"
                  ? "BEFORE / AFTER"
                  : processedImage && viewMode === "current"
                    ? "EDITED PREVIEW"
                    : "ORIGINAL PREVIEW"}
              </div>
              {isProcessing && (
                <div className="preview-updating" role="status">
                  <LoaderCircle className="spin" size={13} />
                  <span>Updating preview</span>
                </div>
              )}
              {file && (
                <div className="canvas-controls" aria-label="Canvas controls">
                  <button
                    className="canvas-control"
                    type="button"
                    onClick={undo}
                    disabled={!canUndo}
                    aria-label="Undo"
                    title="Undo (Ctrl+Z)"
                  >
                    <Undo2 size={14} />
                  </button>
                  <button
                    className="canvas-control"
                    type="button"
                    onClick={redo}
                    disabled={!canRedo}
                    aria-label="Redo"
                    title="Redo (Ctrl+Y)"
                  >
                    <Redo2 size={14} />
                  </button>
                  <span className="canvas-control-divider" />
                  <button
                    className="canvas-control"
                    type="button"
                    onClick={() => adjustZoom(-0.25)}
                    disabled={zoom <= 0.5}
                    aria-label="Zoom out"
                    title="Zoom out"
                  >
                    <ZoomOut size={14} />
                  </button>
                  <span className="zoom-value">{Math.round(zoom * 100)}%</span>
                  <button
                    className="canvas-control"
                    type="button"
                    onClick={() => setZoomToFit()}
                    disabled={zoom === 1 && panOffset.x === 0 && panOffset.y === 0}
                    aria-label="Fit image to canvas"
                    title="Fit image to canvas"
                  >
                    Fit
                  </button>
                  <button
                    className="canvas-control"
                    type="button"
                    onClick={() => adjustZoom(0.25)}
                    disabled={zoom >= 3}
                    aria-label="Zoom in"
                    title="Zoom in"
                  >
                    <ZoomIn size={14} />
                  </button>
                </div>
              )}
              {file && (
                <button
                  className="canvas-reset"
                  type="button"
                  onClick={handleReset}
                  disabled={!processedImage || isProcessing}
                  title="Restore original image"
                >
                  <RotateCcw size={14} />
                  <span>Reset</span>
                </button>
              )}
            </div>

            {previewUrl ? (
              <div
                className={`image-stage ${activeOperation === "crop" && viewMode === "current" ? "crop-mode" : ""} ${zoom > 1 ? "is-zoomed" : ""} ${isPanning ? "is-panning" : ""}`}
                onPointerDown={handlePanPointerDown}
                onPointerMove={handlePanPointerMove}
                onPointerUp={finishPan}
                onPointerCancel={finishPan}
              >
                {viewMode === "compare" && originalUrl && processedUrl ? (
                  <div
                    className="comparison-view"
                    onPointerDown={handleComparisonPointerDown}
                    onPointerMove={handleComparisonPointerMove}
                    onPointerUp={finishComparisonDrag}
                    onPointerCancel={finishComparisonDrag}
                  >
                    <div
                      className="comparison-image-plane"
                      style={{ transform: imageTransform }}
                    >
                      <img
                        className="comparison-image comparison-original"
                        src={originalUrl}
                        alt="Before editing"
                        draggable={false}
                      />
                    </div>
                    <div
                      className="comparison-after-clip"
                      style={{
                        clipPath: `inset(0 0 0 ${comparePosition}%)`,
                      }}
                    >
                      <div
                        className="comparison-image-plane"
                        style={{ transform: imageTransform }}
                      >
                        <img
                          className="comparison-image comparison-after"
                          src={processedUrl}
                          alt="After editing"
                          draggable={false}
                        />
                      </div>
                    </div>
                    <div
                      className="comparison-divider"
                      style={{ left: `${comparePosition}%` }}
                      role="slider"
                      tabIndex={0}
                      aria-label="Before and after comparison"
                      aria-orientation="horizontal"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={comparePosition}
                      aria-valuetext={`${comparePosition}% before, ${100 - comparePosition}% after`}
                      onKeyDown={handleComparisonKeyDown}
                    />
                    <div className="comparison-label comparison-label-before">
                      Before
                    </div>
                    <div className="comparison-label comparison-label-after">
                      After
                    </div>
                  </div>
                ) : (
                  <div
                    className="image-pan-layer"
                    style={{ transform: imageTransform }}
                  >
                    <div className="crop-image-frame" ref={cropFrameRef}>
                      <img
                        key={previewUrl}
                        className="workspace-image"
                        src={previewUrl}
                        alt={
                          processedImage && viewMode === "current"
                            ? "Current edited image"
                            : "Original image"
                        }
                        draggable={false}
                      />
                      {activeOperation === "crop" &&
                        viewMode === "current" && (
                          <div
                            className="crop-interaction"
                            role="presentation"
                            onPointerDown={handleCropPointerDown}
                            onPointerMove={handleCropPointerMove}
                            onPointerUp={handleCropPointerUp}
                            onPointerCancel={() => {
                              cropDragRef.current = null;
                            }}
                          >
                            {cropSelection && operationDimensions && (
                              <div
                                className="crop-selection"
                                style={{
                                  left: `${(cropSelection.x / operationDimensions.width) * 100}%`,
                                  top: `${(cropSelection.y / operationDimensions.height) * 100}%`,
                                  width: `${(cropSelection.width / operationDimensions.width) * 100}%`,
                                  height: `${(cropSelection.height / operationDimensions.height) * 100}%`,
                                }}
                              >
                                <span>
                                  {cropSelection.width} × {cropSelection.height}
                                </span>
                              </div>
                            )}
                          </div>
                        )}
                    </div>
                  </div>
                )}
                {zoom > 1 && activeOperation !== "crop" && (
                  <span className="pan-hint">Drag the image to pan</span>
                )}
              </div>
            ) : (
              <button
                className="empty-canvas"
                type="button"
                onClick={openFilePicker}
              >
                <span className="empty-icon">
                  <ImagePlus size={27} strokeWidth={1.6} />
                </span>
                <strong>Drop your image into the workspace</strong>
                <span>or choose a file from your device</span>
                <span className="empty-formats">JPG · PNG · WEBP <i /> UP TO 10 MB</span>
              </button>
            )}
          </div>

          <div className="workspace-statusbar">
            <div className="statusbar-left">
              <span className="status-online" />
              <span>{file ? "Ready to edit" : "Waiting for an image"}</span>
            </div>
            <div className="statusbar-right">
              {previewDimensions && (
                <span>
                  {previewDimensions.width} × {previewDimensions.height} px
                </span>
              )}
              {file && <span className="statusbar-separator" />}
              {file && <span>{(file.size / (1024 * 1024)).toFixed(2)} MB source</span>}
            </div>
          </div>
        </section>

        <aside className="inspector" aria-label="Operation controls">
          <div className="inspector-header">
            <div>
              <div className="eyebrow">PROPERTIES</div>
              <h2>Adjust image</h2>
            </div>
            <span className="inspector-icon">
              <SelectedIcon size={17} />
            </span>
          </div>

          <div className="active-operation-card">
            <div className="active-operation-icon">
              <SelectedIcon size={18} />
            </div>
            <div>
              <strong>{operationMetadata[activeOperation].label}</strong>
              <p>{operationMetadata[activeOperation].description}</p>
            </div>
          </div>

          <div className="controls-form">
            <div className="controls-heading">
              <span>SETTINGS</span>
              {file && (operationDimensions ?? currentDimensions) && (
                <span>
                  {(operationDimensions ?? currentDimensions)?.width} ×{" "}
                  {(operationDimensions ?? currentDimensions)?.height}
                </span>
              )}
            </div>
            <p className="live-preview-hint">
              {activeOperation === "grayscale" ||
              activeOperation === "rotate" ||
              activeOperation === "edge-detection"
                ? "Preview updates immediately."
                : activeOperation === "crop"
                  ? "Drag on the image to crop, or edit the region below."
                  : "Changes preview automatically as you adjust settings."}
            </p>

            {activeOperation === "resize" && (
              <div className="control-grid">
                <NumberField
                  id="resize-width"
                  label="Width"
                  value={controls.width}
                  min={1}
                  max={8192}
                  suffix="px"
                  onChange={(value) => updateControl("width", value)}
                />
                <NumberField
                  id="resize-height"
                  label="Height"
                  value={controls.height}
                  min={1}
                  max={8192}
                  suffix="px"
                  onChange={(value) => updateControl("height", value)}
                />
                <p className="control-hint grid-span">
                  Output dimensions are capped at 8,192 px per side and 40 MP.
                </p>
              </div>
            )}

            {activeOperation === "brightness" && (
              <SliderField
                id="brightness-offset"
                label="Brightness"
                value={controls.offset}
                min={-255}
                max={255}
                step={1}
                displayValue={`${controls.offset > 0 ? "+" : ""}${controls.offset}`}
                onChange={(value) => updateControl("offset", value)}
              />
            )}

            {activeOperation === "contrast" && (
              <SliderField
                id="contrast-factor"
                label="Contrast"
                value={controls.factor}
                min={0}
                max={3}
                step={0.1}
                displayValue={`${controls.factor.toFixed(1)}×`}
                onChange={(value) => updateControl("factor", value)}
              />
            )}

            {activeOperation === "blur/average" && (
              <SliderField
                id="average-kernel"
                label="Kernel size"
                value={controls.kernelSize}
                min={3}
                max={99}
                step={2}
                displayValue={`${controls.kernelSize} × ${controls.kernelSize}`}
                onChange={(value) => updateControl("kernelSize", value)}
              />
            )}

            {activeOperation === "blur/gaussian" && (
              <div className="control-stack">
                <SliderField
                  id="gaussian-kernel"
                  label="Kernel size"
                  value={controls.kernelSize}
                  min={3}
                  max={99}
                  step={2}
                  displayValue={`${controls.kernelSize} × ${controls.kernelSize}`}
                  onChange={(value) => updateControl("kernelSize", value)}
                />
                <SliderField
                  id="gaussian-sigma"
                  label="Sigma"
                  value={controls.sigma}
                  min={0}
                  max={100}
                  step={0.5}
                  displayValue={controls.sigma.toFixed(1)}
                  onChange={(value) => updateControl("sigma", value)}
                />
              </div>
            )}

            {activeOperation === "edge-detection" && (
              <div className="control-grid">
                <NumberField
                  id="edge-low-threshold"
                  label="Low threshold"
                  value={controls.lowThreshold}
                  min={0}
                  max={254}
                  onChange={(value) => updateControl("lowThreshold", value)}
                />
                <NumberField
                  id="edge-high-threshold"
                  label="High threshold"
                  value={controls.highThreshold}
                  min={1}
                  max={255}
                  onChange={(value) => updateControl("highThreshold", value)}
                />
                <p className="control-hint grid-span">
                  High threshold must exceed low threshold.
                </p>
              </div>
            )}

            {activeOperation === "rotate" && (
              <SliderField
                id="rotation-angle"
                label="Angle"
                value={controls.angle}
                min={-360}
                max={360}
                step={1}
                displayValue={`${controls.angle}°`}
                onChange={(value) => updateControl("angle", value)}
              />
            )}

            {activeOperation === "crop" && (
              <div className="control-grid">
                <NumberField
                  id="crop-x"
                  label="X position"
                  value={controls.x}
                  min={0}
                  max={Math.max(0, (operationDimensions?.width ?? 1) - 1)}
                  suffix="px"
                  onChange={(value) => updateControl("x", value)}
                />
                <NumberField
                  id="crop-y"
                  label="Y position"
                  value={controls.y}
                  min={0}
                  max={Math.max(0, (operationDimensions?.height ?? 1) - 1)}
                  suffix="px"
                  onChange={(value) => updateControl("y", value)}
                />
                <NumberField
                  id="crop-width"
                  label="Width"
                  value={controls.cropWidth}
                  min={1}
                  max={operationDimensions?.width ?? 8192}
                  suffix="px"
                  onChange={(value) => updateControl("cropWidth", value)}
                />
                <NumberField
                  id="crop-height"
                  label="Height"
                  value={controls.cropHeight}
                  min={1}
                  max={operationDimensions?.height ?? 8192}
                  suffix="px"
                  onChange={(value) => updateControl("cropHeight", value)}
                />
                <p className="control-hint grid-span">
                  Crop coordinates use the current image’s top-left corner as the origin.
                </p>
              </div>
            )}

            {activeOperation === "grayscale" && (
              <div className="grayscale-note">
                <span className="grayscale-swatch" />
                <p>
                  Grayscale is applied immediately when selected. Keep
                  adjusting other tools to continue editing.
                </p>
              </div>
            )}

            <div className="form-actions">
              {processedImage && (
                <button
                  className="reset-link"
                  type="button"
                  onClick={handleReset}
                  disabled={isProcessing || isExporting}
                >
                  <RotateCcw size={14} />
                  Restore original
                </button>
              )}
            </div>
          </div>

          {file && (
            <section className="history-panel" aria-label="Editing history">
              <div className="history-heading">
                <span>EDIT HISTORY</span>
                <span>
                  {historyIndex + 1} / {history.length}
                </span>
              </div>
              <ol className="history-list">
                {history.map((entry, index) => (
                  <li key={entry.id}>
                    <button
                      className={`history-entry ${index === historyIndex ? "is-current" : ""}`}
                      type="button"
                      onClick={() => selectHistoryEntry(index)}
                      aria-current={index === historyIndex ? "step" : undefined}
                      title={`Restore ${entry.label}`}
                    >
                      <span className="history-index">{index}</span>
                      <span className="history-label">{entry.label}</span>
                      {index === historyIndex && (
                        <span className="history-current">Current</span>
                      )}
                    </button>
                  </li>
                ))}
              </ol>
              {history.length > 1 && (
                <p className="history-shortcuts">Ctrl+Z undo · Ctrl+Y redo</p>
              )}
            </section>
          )}

          <div className="inspector-footer">
            <span className="footer-lock"><Check size={12} /></span>
            <p>Your image stays in this workspace and is processed by ImageLab.</p>
          </div>
        </aside>
      </main>
    </div>
  );
}

export default App;
