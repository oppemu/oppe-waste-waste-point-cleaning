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
    workDateInput.value = today();
    const workTimeInput = document.getElementById("workTime");
    const workEndTime = document.getElementById("workEndTime");

    const operatorNameInput = document.getElementById("operatorName");
    const coworkerInput = document.getElementById("coworkerInput");

    const selectedStationsDetailList = document.getElementById("selectedStationsDetailList");
    const cleaningResultGroup = document.getElementById("cleaningResultGroup");

    const accountStatus = document.getElementById("wp-account");
    const accountCheck = document.getElementById("wp-account-check");
    const saveStatus = document.getElementById("wp-save-status");
    const reason = document.getElementById("wp-reason");
    const reasonGroup = document.getElementById("wp-reason-group");
    const cleared = "ล้างทำความสะอาดแล้ว";
    let requestId = crypto.randomUUID(), proof = "", sending = false, checking = false;
    function today() {
        const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Bangkok",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()).map(x=>[x.type,x.value]));
        return p.year+"-"+p.month+"-"+p.day;
    }
    async function verifyAccount() {
        if(sending||checking)return;
        checking=true;proof="";submitBtn.disabled=true;accountCheck && (accountCheck.disabled=true);operatorNameInput.value="";
        accountStatus.textContent="กำลังเปิดฟอร์ม…";
        try {
            const result=await WastePointRelay.request({action:"wastePointFormAccess",draftId:requestId});
            if(!result?.authorized || result.version!==3 || !/^[a-f0-9]{64}$/.test(result.accountProof) || !result.staffName)throw Error("ยังยืนยันบัญชีไม่ได้");
            proof=result.accountProof;
            operatorNameInput.value=result.staffName;
            accountStatus.textContent="พร้อมบันทึก";
            submitBtn.disabled=false;
        } catch(err) {
            accountStatus.textContent=err.message || "กรุณาลงชื่อเข้าใช้บัญชีมหิดล";
        } finally { checking=false;accountCheck && (accountCheck.disabled=false); }
    }
    accountCheck?.addEventListener("click",()=>void verifyAccount());
    let selectedStations = [];
    let selectedCleaningResult = "";
    let selectedCoworkers = [];
    let tempCoworkerSelection = [];

    const stationDetailsMap = {};
    const photoJobs = new Map();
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
            btn.setAttribute("aria-pressed", String(isSelected));
            btn.setAttribute("aria-label", stName);

            btn.addEventListener("click", () => {
                const index = stations.indexOf(stName);
                if (isSelected) {
                    selectedStations = selectedStations.filter((item) => item !== stName);
                } else {
                    selectedStations.push(stName);
                }
                renderStationButtons();
                stationListGroup.children[index]?.focus({preventScroll:true});
                renderSelectedStationDetails();
            });

            stationListGroup.appendChild(btn);
        });
        const next = document.getElementById("wp-next");
        next.disabled = selectedStations.length === 0;
        document.getElementById("wp-count").textContent = selectedStations.length
          ? "เลือกแล้ว " + selectedStations.length + " จุด" : "ยังไม่ได้เลือกจุด";
        document.getElementById("wp-selection").textContent = selectedStations.join(" · ");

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
        const jobKey = stName+"|"+slotKey;
        const fileNameSpan = document.createElement("span");
        fileNameSpan.className = "file-name-text";
        fileNameSpan.textContent = currentPhoto ? currentPhoto.fileName : "ไม่ได้เลือกไฟล์ใด";

        const statusDiv = document.createElement("div");
        statusDiv.className = "image-status";
        statusDiv.textContent = currentPhoto ? `แนบแล้ว (${currentPhoto.sizeKB} KB)` : photoJobs.get(jobKey)?.message || "";

        fileInput.addEventListener("change", async (e) => {
            const file = e.target.files?.[0];
            stationDetailsMap[stName][slotKey] = null;
            if (!file) {
                photoJobs.delete(jobKey);
                fileNameSpan.textContent = "ไม่ได้เลือกไฟล์ใด";
                statusDiv.textContent = "";
                return;
            }
            const job = {pending:true,message:"กำลังเตรียมรูปภาพ…",status:statusDiv};
            photoJobs.set(jobKey,job);
            fileNameSpan.textContent = file.name;
            statusDiv.textContent = job.message;
            try {
                const compressed = await compressImageToUnder1MB(file, maxImageBytes);
                if(photoJobs.get(jobKey)!==job)return;
                stationDetailsMap[stName][slotKey] = compressed;
                photoJobs.delete(jobKey);
                job.status.textContent = `แนบแล้ว (${compressed.sizeKB} KB)`;
            } catch (error) {
                if(photoJobs.get(jobKey)!==job)return;
                job.pending=false;job.message=error?.message||"แนบรูปไม่ได้ กรุณาเลือกใหม่";
                job.status.textContent=job.message;
            }
        });
        if(photoJobs.has(jobKey))photoJobs.get(jobKey).status=statusDiv;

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
        reasonGroup.hidden = !selectedCleaningResult || selectedCleaningResult === cleared;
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

    renderStationButtons();
    renderSelectedStationDetails();
    renderCleaningResultButtons();

    const step = (detail, focus = true) => {
        document.getElementById("wp-field-picker").hidden = detail;
        document.getElementById("wp-field-detail").hidden = !detail;
        if (focus) {
            document.getElementById(detail ? "wp-field-title" : "wp-pick-title").focus({preventScroll:true});
            window.scrollTo({top:0,behavior:"instant"});
        }
    };
    document.getElementById("wp-next").addEventListener("click",()=>{ if(selectedStations.length)step(true); });
    document.getElementById("wp-back").addEventListener("click",()=>step(false));
    for (const [button,review] of [["wp-open-field",false],["wp-open-review",true]]) {
        document.getElementById(button).addEventListener("click",()=>{
            if(sending)return;
            form.hidden = review;
            document.getElementById("wpr").hidden = !review;
            document.getElementById(button).setAttribute("aria-current","step");
            document.getElementById(review ? "wp-open-field" : "wp-open-review").removeAttribute("aria-current");
            const heading = review ? "wpr-title" : document.getElementById("wp-field-detail").hidden ? "wp-pick-title" : "wp-field-title";
            document.getElementById(heading).focus({preventScroll:true});
            window.scrollTo({top:0,behavior:"instant"});
        });
    }

    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!proof || sending || submitBtn.disabled) return;
        if (!selectedStations.length || !workDateInput.value || !workTimeInput.value || !workEndTime.value || !selectedCleaningResult) {
            saveStatus.textContent="เลือกจุด วันที่ เวลาเริ่ม–เสร็จ และผลการทำความสะอาดให้ครบ";
            return;
        }
        if (workEndTime.value < workTimeInput.value) {saveStatus.textContent="เวลาล้างเสร็จต้องไม่ก่อนเวลาเริ่มล้าง";workEndTime.focus();return;}
        if (selectedCleaningResult!==cleared && !reason.value.trim()) {
            saveStatus.textContent="ระบุรายละเอียดที่ยังทำไม่เสร็จ";reason.focus();return;
        }
        const selectedPhotoJobs=[...photoJobs.entries()].filter(([k])=>selectedStations.some(site=>k.startsWith(site+"|")));
        if(selectedPhotoJobs.length){
            saveStatus.textContent=selectedPhotoJobs.some(([,job])=>job.pending)?"รอให้ระบบเตรียมรูปเสร็จก่อนบันทึก":"มีรูปที่แนบไม่ได้ กรุณาเลือกไฟล์ใหม่ก่อนบันทึก";
            return;
        }
        const picture = x => x ? {mimeType:x.mimeType,base64:x.base64} : null;
        const sites = selectedStations.map(name=>{
            const x=stationDetailsMap[name];
            return {id:Number(name.split(" ")[0]),pickup:x.collectStatus,before:picture(x.beforePhoto),after:picture(x.afterPhoto),
                    original:{overflow:x.garbageOverflow,water:x.stagnantWater,odor:x.odorPest}};
        });
        const payload={type:"clean",payloadVersion:2,requestId,workDate:workDateInput.value,workTime:workTimeInput.value,workEndTime:workEndTime.value,
                       cleaning:selectedCleaningResult,reason:reason.value.trim(),originalCrew:selectedCoworkers.slice(),sites};
        sending=true;form.setAttribute("aria-busy","true");submitBtn.textContent="กำลังบันทึก…";
        saveStatus.textContent="รอระบบยืนยันการบันทึก";
        const inputs=[...form.querySelectorAll("button,input,textarea")].filter(x=>!x.disabled);
        inputs.forEach(x=>x.disabled=true);
        try {
            const receipt=await WastePointRelay.request({action:"wastePointOriginalSubmit",accountProof:proof,payload},120000);
            const n=sites.reduce((count,s)=>count+Number(!!s.before)+Number(!!s.after),0);
            if(receipt?.ok!==true || receipt.siteCount!==sites.length || receipt.photoCount!==n || !/^WP-[a-f0-9]{32}$/.test(receipt.id))throw Error("ยังยืนยันการบันทึกไม่ได้");
            const message="บันทึกแล้ว "+receipt.siteCount+" จุด · เลขบันทึก "+receipt.id;
            saveStatus.textContent=message;
            document.getElementById("wp-receipt").textContent=message;
            if(selectedCleaningResult===cleared)document.dispatchEvent(new CustomEvent("wp-wash-saved",{detail:{id:receipt.id,sites}}));
            successPopup.classList.remove("hidden");
        } catch (err) {
            saveStatus.textContent=(err?.message || "ยังยืนยันผลไม่ได้")+" ข้อมูลเดิมยังอยู่";
            if(["WASTE_POINT_SIGNIN","WASTE_POINT_ACCOUNT_CHANGED"].includes(err?.code))proof="";
        } finally {
            inputs.forEach(x=>x.disabled=false);
            sending=false;form.removeAttribute("aria-busy");
            submitBtn.disabled=!proof||!successPopup.classList.contains("hidden");submitBtn.textContent="บันทึกข้อมูล";
        }
    });

    successPopup.addEventListener("click", function (e) {
        if (e.target === successPopup || e.target.closest(".popup-content")) {
            successPopup.classList.add("hidden");
            form.reset();
            step(false);

            selectedStations = [];
            photoJobs.clear();
            selectedCleaningResult = "";
            selectedCoworkers = [];
            coworkerInput.value = "";
            workDateInput.value = today();
            workTimeInput.value = "";
            workEndTime.value = "";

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

            requestId=crypto.randomUUID();
            proof="";
            void verifyAccount();

            renderStationButtons();
            renderSelectedStationDetails();
            renderCleaningResultButtons();

            submitBtn.disabled = true;
            submitBtn.textContent = "บันทึกข้อมูล";
            window.scrollTo({ top: 0, behavior: "smooth" });
        }
    });
    window.addEventListener("online",()=>{if(!proof)void verifyAccount();});
    void verifyAccount();
});
