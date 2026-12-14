function formatThaiDayMonthYearBE(dateString) {
    if (!dateString) return "";
    const parts = dateString.split("-");
    const dateObj = parts.length === 3
        ? new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
        : new Date(dateString);
    if (Number.isNaN(dateObj.getTime())) return "";
    const months = [
        "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
        "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"
    ];
    return `${dateObj.getDate()} ${months[dateObj.getMonth()]} พ.ศ. ${dateObj.getFullYear() + 543}`;
}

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

    const maxDim = 1600;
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

document.addEventListener("DOMContentLoaded", () => {
    const stations = (typeof CONFIG !== "undefined" && Array.isArray(CONFIG.STATIONS))
        ? CONFIG.STATIONS
        : [];
    const collectOptions = (typeof CONFIG !== "undefined" && Array.isArray(CONFIG.COLLECT_STATUS_OPTIONS))
        ? CONFIG.COLLECT_STATUS_OPTIONS
        : ["เก็บ", "ไม่เก็บ"];
    const overflowOptions = (typeof CONFIG !== "undefined" && Array.isArray(CONFIG.GARBAGE_OVERFLOW_OPTIONS))
        ? CONFIG.GARBAGE_OVERFLOW_OPTIONS
        : ["ขยะไม่ล้น", "ขยะล้นถัง"];
    const stagnantOptions = (typeof CONFIG !== "undefined" && Array.isArray(CONFIG.STAGNANT_WATER_OPTIONS))
        ? CONFIG.STAGNANT_WATER_OPTIONS
        : ["ไม่มีน้ำขัง", "มีน้ำขัง"];
    const odorOptions = (typeof CONFIG !== "undefined" && Array.isArray(CONFIG.ODOR_PEST_OPTIONS))
        ? CONFIG.ODOR_PEST_OPTIONS
        : ["มีกลิ่น", "ไม่มีกลิ่น"];
    const cleaningResults = (typeof CONFIG !== "undefined" && Array.isArray(CONFIG.CLEANING_RESULTS))
        ? CONFIG.CLEANING_RESULTS
        : ["ล้างทำความสะอาดแล้ว", "เก็บกวาดหรือทำความสะอาดบางส่วน", "ยังไม่ได้ทำ"];
    const staffList = (typeof CONFIG !== "undefined" && Array.isArray(CONFIG.STAFF_LIST))
        ? CONFIG.STAFF_LIST
        : [];
    const maxImageBytes = (typeof CONFIG !== "undefined" && CONFIG.MAX_IMAGE_BYTES)
        ? CONFIG.MAX_IMAGE_BYTES
        : 1024 * 1024;

    const form = document.getElementById("wasteStationForm");
    const submitBtn = document.getElementById("submitBtn");
    const successPopup = document.getElementById("successPopup");

    const coworkerPopup = document.getElementById("coworkerPopup");
    const coworkerSearchInput = document.getElementById("coworkerSearchInput");
    const coworkerOptionList = document.getElementById("coworkerOptionList");
    const confirmCoworkerBtn = document.getElementById("confirmCoworkerBtn");

    const stationListGroup = document.getElementById("stationListGroup");
    const workDateInput = document.getElementById("workDate");
    workDateInput.valueAsDate = new Date();
    const workTimeInput = document.getElementById("workTime");

    const operatorNameInput = document.getElementById("operatorName");
    const operatorDropdown = document.getElementById("operatorDropdown");
    const coworkerInput = document.getElementById("coworkerInput");

    const selectedStationsDetailList = document.getElementById("selectedStationsDetailList");
    const cleaningResultGroup = document.getElementById("cleaningResultGroup");

    let submitDelayTimer = null;
    let selectedStations = [];
    let selectedCleaningResult = "";
    let selectedCoworkers = [];
    let tempCoworkerSelection = [];

    const stationDetailsMap = {};
    stations.forEach((stName) => {
        stationDetailsMap[stName] = {
            collectStatus: "",
            garbageOverflow: "",
            stagnantWater: "",
            odorPest: "",
            beforePhoto: null,
            afterPhoto: null
        };
    });

    function renderCoworkerPopupList(filterText = "") {
        const q = (filterText || "").trim().toLowerCase();
        const filtered = q
            ? staffList.filter((name) => {
                const clean = name.replace(/^(นาย|นางสาว|นาง)/, "").toLowerCase();
                return name.toLowerCase().includes(q) || clean.includes(q);
            })
            : staffList;

        coworkerOptionList.innerHTML = "";
        filtered.forEach((person) => {
            const lbl = document.createElement("label");
            lbl.className = "option-card";

            const cb = document.createElement("input");
            cb.type = "checkbox";
            cb.value = person;
            cb.checked = tempCoworkerSelection.includes(person);

            cb.addEventListener("change", () => {
                if (cb.checked) {
                    if (!tempCoworkerSelection.includes(person)) {
                        tempCoworkerSelection.push(person);
                    }
                } else {
                    tempCoworkerSelection = tempCoworkerSelection.filter((p) => p !== person);
                }
            });

            const span = document.createElement("span");
            span.textContent = person;

            lbl.appendChild(cb);
            lbl.appendChild(span);
            coworkerOptionList.appendChild(lbl);
        });
    }

    coworkerInput.addEventListener("click", () => {
        tempCoworkerSelection = [...selectedCoworkers];
        coworkerSearchInput.value = "";
        renderCoworkerPopupList("");
        coworkerPopup.classList.remove("hidden");
        coworkerSearchInput.focus();
    });

    coworkerSearchInput.addEventListener("input", function () {
        renderCoworkerPopupList(this.value);
    });

    confirmCoworkerBtn.addEventListener("click", () => {
        selectedCoworkers = [...tempCoworkerSelection];
        coworkerInput.value = selectedCoworkers.join(", ");
        coworkerPopup.classList.add("hidden");
    });

    coworkerPopup.addEventListener("click", (e) => {
        if (e.target === coworkerPopup) {
            coworkerPopup.classList.add("hidden");
        }
    });

    function renderStationButtons() {
        stationListGroup.innerHTML = "";
        stations.forEach((stName) => {
            const isSelected = selectedStations.includes(stName);
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "choice-btn" + (isSelected ? " active" : "");
            btn.textContent = stName;

            btn.addEventListener("click", () => {
                if (isSelected) {
                    selectedStations = selectedStations.filter((item) => item !== stName);
                } else {
                    selectedStations.push(stName);
                }
                renderStationButtons();
                renderSelectedStationDetails();
            });

            stationListGroup.appendChild(btn);
        });
    }

    function createTwoChoiceBlock(stName, stateKey, labelText, optionsArr) {
        const block = document.createElement("div");
        block.className = "sub-field-block";

        const lbl = document.createElement("span");
        lbl.className = "sub-field-label";
        lbl.textContent = labelText;
        block.appendChild(lbl);

        const row = document.createElement("div");
        row.className = "two-option-row";

        const stState = stationDetailsMap[stName];
        optionsArr.forEach((optText) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "mini-choice-btn" + (stState[stateKey] === optText ? " active" : "");
            btn.textContent = optText;
            btn.addEventListener("click", () => {
                stState[stateKey] = (stState[stateKey] === optText) ? "" : optText;
                renderSelectedStationDetails();
            });
            row.appendChild(btn);
        });

        block.appendChild(row);
        return block;
    }

    function createPhotoBlock(stName, slotKey, labelText) {
        const block = document.createElement("div");
        block.className = "sub-field-block";

        const lbl = document.createElement("span");
        lbl.className = "sub-field-label";
        lbl.textContent = labelText;
        block.appendChild(lbl);

        const uploadBox = document.createElement("div");
        uploadBox.className = "file-upload-box";

        const safeId = `photo_${slotKey}_${stName.replace(/[^a-zA-Z0-9ก-๙]/g, "_")}`;
        const fileInput = document.createElement("input");
        fileInput.type = "file";
        fileInput.id = safeId;
        fileInput.accept = "image/*";
        fileInput.className = "file-input-hidden";

        const fileBtn = document.createElement("label");
        fileBtn.htmlFor = safeId;
        fileBtn.className = "file-upload-btn";
        fileBtn.textContent = "เลือกไฟล์";

        const currentPhoto = stationDetailsMap[stName][slotKey];
        const fileNameSpan = document.createElement("span");
        fileNameSpan.className = "file-name-text";
        fileNameSpan.textContent = currentPhoto ? currentPhoto.fileName : "ไม่ได้เลือกไฟล์ใด";

        const statusDiv = document.createElement("div");
        statusDiv.className = "image-status";
        statusDiv.textContent = currentPhoto ? `แนบแล้ว (${currentPhoto.sizeKB} KB)` : "";

        fileInput.addEventListener("change", async (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file) {
                stationDetailsMap[stName][slotKey] = null;
                fileNameSpan.textContent = "ไม่ได้เลือกไฟล์ใด";
                statusDiv.textContent = "";
                return;
            }
            fileNameSpan.textContent = file.name;
            statusDiv.textContent = "กำลังเตรียมรูปภาพ...";
            const compressed = await compressImageToUnder1MB(file, maxImageBytes);
            stationDetailsMap[stName][slotKey] = compressed;
            statusDiv.textContent = `แนบแล้ว (${compressed.sizeKB} KB)`;
        });

        uploadBox.appendChild(fileInput);
        uploadBox.appendChild(fileBtn);
        uploadBox.appendChild(fileNameSpan);
        block.appendChild(uploadBox);
        block.appendChild(statusDiv);

        return block;
    }

    function renderSelectedStationDetails() {
        selectedStationsDetailList.innerHTML = "";
        if (!selectedStations.length) {
            const hint = document.createElement("p");
            hint.className = "empty-hint-text";
            hint.textContent = "ยังไม่ได้เลือกจุดพักขยะ";
            selectedStationsDetailList.appendChild(hint);
            return;
        }

        selectedStations.forEach((stName) => {
            const card = document.createElement("div");
            card.className = "station-detail-card";

            const heading = document.createElement("div");
            heading.className = "station-detail-heading";
            heading.textContent = stName;
            card.appendChild(heading);

            card.appendChild(createTwoChoiceBlock(stName, "collectStatus", "เทศบาลมาเก็บไหม", collectOptions));
            card.appendChild(createTwoChoiceBlock(stName, "garbageOverflow", "ขยะล้นหรือมีขยะตกค้าง", overflowOptions));
            card.appendChild(createTwoChoiceBlock(stName, "stagnantWater", "คราบน้ำขยะหรือน้ำขัง", stagnantOptions));
            card.appendChild(createTwoChoiceBlock(stName, "odorPest", "กลิ่นหรือสัตว์พาหะ", odorOptions));
            card.appendChild(createPhotoBlock(stName, "beforePhoto", "รูปภาพก่อนทำ"));
            card.appendChild(createPhotoBlock(stName, "afterPhoto", "รูปภาพหลังทำ"));

            selectedStationsDetailList.appendChild(card);
        });
    }

    function renderCleaningResultButtons() {
        cleaningResultGroup.innerHTML = "";
        cleaningResults.forEach((resText) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "choice-btn" + (selectedCleaningResult === resText ? " active" : "");
            btn.textContent = resText;
            btn.addEventListener("click", () => {
                selectedCleaningResult = (selectedCleaningResult === resText) ? "" : resText;
                renderCleaningResultButtons();
            });
            cleaningResultGroup.appendChild(btn);
        });
    }

    function renderOperatorMatches(queryText) {
        const q = (queryText || "").trim().toLowerCase();
        const matches = q
            ? staffList.filter((name) => {
                const clean = name.replace(/^(นาย|นางสาว|นาง)/, "").toLowerCase();
                return name.toLowerCase().startsWith(q) || clean.startsWith(q);
            })
            : staffList;

        operatorDropdown.innerHTML = "";
        if (!matches.length) {
            operatorDropdown.classList.add("hidden");
            return;
        }

        matches.forEach((name) => {
            const div = document.createElement("div");
            div.className = "autocomplete-item";
            div.textContent = name;
            div.addEventListener("mousedown", (e) => {
                e.preventDefault();
                operatorNameInput.value = name;
                operatorDropdown.classList.add("hidden");
            });
            operatorDropdown.appendChild(div);
        });
        operatorDropdown.classList.remove("hidden");
    }

    operatorNameInput.addEventListener("focus", () => renderOperatorMatches(operatorNameInput.value));
    operatorNameInput.addEventListener("input", function () {
        renderOperatorMatches(this.value);
    });

    document.addEventListener("click", (e) => {
        if (!operatorNameInput.contains(e.target) && !operatorDropdown.contains(e.target)) {
            operatorDropdown.classList.add("hidden");
        }
    });

    const cachedOperator = localStorage.getItem("cached_waste_station_operator");
    operatorNameInput.value = cachedOperator || (staffList[0] || "");

    renderStationButtons();
    renderSelectedStationDetails();
    renderCleaningResultButtons();

    form.addEventListener("submit", (e) => {
        e.preventDefault();
        if (submitBtn.disabled) return;

        submitBtn.disabled = true;
        submitBtn.textContent = "กำลังส่ง...";

        const operatorVal = operatorNameInput.value.trim();
        if (operatorVal) {
            localStorage.setItem("cached_waste_station_operator", operatorVal);
        }

        const now = new Date();
        const itemsPayload = selectedStations.map((stName) => {
            const st = stationDetailsMap[stName] || {};
            return {
                station: stName,
                collectStatus: st.collectStatus || "",
                garbageOverflow: st.garbageOverflow || "",
                stagnantWater: st.stagnantWater || "",
                odorPest: st.odorPest || "",
                beforePhoto: st.beforePhoto ? {
                    fileName: st.beforePhoto.fileName,
                    mimeType: st.beforePhoto.mimeType,
                    base64: st.beforePhoto.base64
                } : null,
                afterPhoto: st.afterPhoto ? {
                    fileName: st.afterPhoto.fileName,
                    mimeType: st.afterPhoto.mimeType,
                    base64: st.afterPhoto.base64
                } : null
            };
        });

        const payload = new URLSearchParams();
        payload.append("workDate", formatThaiDayMonthYearBE(workDateInput.value) || formatThaiDayMonthYearBE(now.toISOString().slice(0, 10)));
        payload.append("workTime", workTimeInput.value || "");
        payload.append("operatorName", operatorVal);
        payload.append("coworkers", selectedCoworkers.join(", "));
        payload.append("cleaningResult", selectedCleaningResult);
        payload.append("itemsJson", JSON.stringify(itemsPayload));

        if (typeof CONFIG !== "undefined" && CONFIG.WEB_APP_URL && CONFIG.WEB_APP_URL !== "ใส่_URL_ของ_APPS_SCRIPT_ตรวจและล้างจุดพักขยะ_ที่นี่") {
            fetch(CONFIG.WEB_APP_URL, {
                method: "POST",
                body: payload,
                mode: "no-cors"
            }).catch((err) => console.error("Background send error:", err));
        }

        if (submitDelayTimer) clearTimeout(submitDelayTimer);
        submitDelayTimer = setTimeout(() => {
            submitBtn.textContent = "บันทึกแล้ว";
            successPopup.classList.remove("hidden");
        }, 3000);
    });

    successPopup.addEventListener("click", function (e) {
        if (e.target === successPopup || e.target.closest(".popup-content")) {
            successPopup.classList.add("hidden");
            form.reset();

            selectedStations = [];
            selectedCleaningResult = "";
            selectedCoworkers = [];
            coworkerInput.value = "";
            workDateInput.valueAsDate = new Date();
            workTimeInput.value = "";

            Object.keys(stationDetailsMap).forEach((k) => {
                stationDetailsMap[k] = {
                    collectStatus: "",
                    garbageOverflow: "",
                    stagnantWater: "",
                    odorPest: "",
                    beforePhoto: null,
                    afterPhoto: null
                };
            });

            const savedOp = localStorage.getItem("cached_waste_station_operator");
            operatorNameInput.value = savedOp || (staffList[0] || "");

            renderStationButtons();
            renderSelectedStationDetails();
            renderCleaningResultButtons();

            submitBtn.disabled = false;
            submitBtn.textContent = "บันทึกข้อมูล";
            window.scrollTo({ top: 0, behavior: "smooth" });
        }
    });
});