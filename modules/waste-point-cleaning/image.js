async function compressImageToUnder1MB(file, maxBytes = 1024 * 1024) {
    const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });

    const img = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = dataUrl;
    });

    const maxDim = 800;
    let scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    let quality = 0.82;
    let blob = null;

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    for (let i = 0; i < 8; i++) {
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
        if (blob && blob.size <= maxBytes) break;

        if (quality > 0.35) {
            quality -= 0.1;
        } else {
            scale *= 0.8;
        }
    }

    if (!blob || blob.size > maxBytes) throw new Error("รูปใหญ่เกินไป กรุณาเลือกใหม่");

    const base64 = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result).split(",")[1]);
        r.onerror = reject;
        r.readAsDataURL(blob);
    });

    return {
        fileName: file.name.replace(/\.[^.]+$/, "") + ".jpg",
        mimeType: "image/jpeg",
        base64,
        sizeKB: Math.round((blob ? blob.size : 0) / 1024)
    };
}

