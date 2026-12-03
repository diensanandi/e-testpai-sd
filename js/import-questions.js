// Modul Ekstraksi & Parser Soal dari File Word (.docx / .doc), PDF (.pdf), dan Teks
// Mendukung 100% offline di browser untuk .docx & .pdf digital, serta fallback server untuk .doc / PDF kompleks.

(function (global) {
  // ---------------- ZIP / DOCX READER (PURE JS) ----------------
  function findEocdOffset(u8) {
    const min = Math.max(0, u8.length - 65557);
    for (let i = u8.length - 22; i >= min; i--) {
      if (u8[i] === 0x50 && u8[i + 1] === 0x4b && u8[i + 2] === 0x05 && u8[i + 3] === 0x06) {
        return i;
      }
    }
    return -1;
  }

  async function inflateRaw(compressedBytes) {
    if (typeof DecompressionStream === "undefined") {
      throw new Error("Browser tidak mendukung DecompressionStream untuk membaca .docx secara langsung.");
    }
    const ds = new DecompressionStream("deflate-raw");
    const writer = ds.writable.getWriter();
    writer.write(compressedBytes);
    writer.close();
    const out = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(out);
  }

  async function inflateZlib(compressedBytes) {
    if (typeof DecompressionStream === "undefined") {
      throw new Error("Browser tidak mendukung DecompressionStream.");
    }
    try {
      const ds = new DecompressionStream("deflate");
      const writer = ds.writable.getWriter();
      writer.write(compressedBytes);
      writer.close();
      const out = await new Response(ds.readable).arrayBuffer();
      return new Uint8Array(out);
    } catch (_) {
      // Fallback: strip 2-byte zlib header and try deflate-raw
      if (compressedBytes.length > 6) {
        return inflateRaw(compressedBytes.slice(2));
      }
      throw _;
    }
  }

  async function readZipEntry(arrayBuffer, targetFileName) {
    const u8 = new Uint8Array(arrayBuffer);
    const view = new DataView(arrayBuffer);
    const eocd = findEocdOffset(u8);
    if (eocd < 0) throw new Error("Berkas bukan arsip .docx yang valid.");

    const totalEntries = view.getUint16(eocd + 10, true);
    const cdOffset = view.getUint32(eocd + 16, true);
    const decoder = new TextDecoder("utf-8");

    let pos = cdOffset;
    for (let i = 0; i < totalEntries; i++) {
      if (view.getUint32(pos, true) !== 0x02014b50) break;
      const method = view.getUint16(pos + 10, true);
      const compSize = view.getUint32(pos + 20, true);
      const nameLen = view.getUint16(pos + 28, true);
      const extraLen = view.getUint16(pos + 30, true);
      const commentLen = view.getUint16(pos + 32, true);
      const localOffset = view.getUint32(pos + 42, true);

      const entryName = decoder.decode(u8.subarray(pos + 46, pos + 46 + nameLen));
      if (entryName === targetFileName) {
        if (view.getUint32(localOffset, true) !== 0x04034b50) {
          throw new Error("Header berkas .docx rusak.");
        }
        const lfNameLen = view.getUint16(localOffset + 26, true);
        const lfExtraLen = view.getUint16(localOffset + 28, true);
        const dataStart = localOffset + 30 + lfNameLen + lfExtraLen;
        const compBytes = u8.subarray(dataStart, dataStart + compSize);
        if (method === 0) return compBytes;
        if (method === 8) return inflateRaw(compBytes);
        throw new Error("Metode kompresi ZIP tidak didukung: " + method);
      }
      pos += 46 + nameLen + extraLen + commentLen;
    }
    throw new Error(`Berkas '${targetFileName}' tidak ditemukan di dalam dokumen Word.`);
  }

  async function extractTextFromDocx(arrayBuffer) {
    const xmlBytes = await readZipEntry(arrayBuffer, "word/document.xml");
    const xmlStr = new TextDecoder("utf-8").decode(xmlBytes);
    const doc = new DOMParser().parseFromString(xmlStr, "application/xml");
    const paragraphs = Array.from(doc.getElementsByTagNameNS("*", "p"));
    const lines = [];

    paragraphs.forEach((p) => {
      let line = "";
      const runs = Array.from(p.childNodes);
      // Rekursif sederhana untuk membaca w:t, w:tab, w:br
      const walk = (node) => {
        if (!node) return;
        const ln = node.localName;
        if (ln === "t") {
          line += node.textContent || "";
        } else if (ln === "tab") {
          line += " ";
        } else if (ln === "br" || ln === "cr") {
          lines.push(line);
          line = "";
        } else if (node.childNodes && node.childNodes.length) {
          for (let i = 0; i < node.childNodes.length; i++) {
            walk(node.childNodes[i]);
          }
        }
      };
      runs.forEach(walk);
      lines.push(line);
    });

    return lines
      .map((l) => l.replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").trim())
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  // ---------------- PDF TEXT EXTRACTOR (PURE JS) ----------------
  function decodePdfLiteralString(raw) {
    let out = "";
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      if (ch === "\\") {
        i++;
        if (i >= raw.length) break;
        const esc = raw[i];
        if (esc === "n") out += "\n";
        else if (esc === "r") out += "\r";
        else if (esc === "t") out += "\t";
        else if (esc === "b") out += "\b";
        else if (esc === "f") out += "\f";
        else if (esc === "(" || esc === ")" || esc === "\\") out += esc;
        else if (esc >= "0" && esc <= "7") {
          let oct = esc;
          if (i + 1 < raw.length && raw[i + 1] >= "0" && raw[i + 1] <= "7") oct += raw[++i];
          if (i + 1 < raw.length && raw[i + 1] >= "0" && raw[i + 1] <= "7") oct += raw[++i];
          out += String.fromCharCode(parseInt(oct, 8));
        } else {
          out += esc;
        }
      } else {
        out += ch;
      }
    }
    return out;
  }

  function hexToCodeStr(hex) {
    const clean = hex.replace(/\s+/g, "");
    let s = "";
    for (let i = 0; i < clean.length; i += 4) {
      const chunk = clean.slice(i, i + 4);
      if (chunk.length === 4) s += String.fromCharCode(parseInt(chunk, 16));
      else if (chunk.length === 2) s += String.fromCharCode(parseInt(chunk, 16));
    }
    return s;
  }

  function parseToUnicodeCMap(cmapText) {
    const map = {};
    const bfcharBlocks = cmapText.matchAll(/beginbfchar([\s\S]*?)endbfchar/g);
    for (const blk of bfcharBlocks) {
      const pairs = blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g);
      for (const p of pairs) {
        map[p[1].toUpperCase()] = hexToCodeStr(p[2]);
      }
    }
    const bfrangeBlocks = cmapText.matchAll(/beginbfrange([\s\S]*?)endbfrange/g);
    for (const blk of bfrangeBlocks) {
      const lines = blk[1].split(/\r?\n/);
      for (const ln of lines) {
        const m = ln.match(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/);
        if (m) {
          const start = parseInt(m[1], 16);
          const end = parseInt(m[2], 16);
          let dst = parseInt(m[3], 16);
          const padLen = m[1].length;
          for (let c = start; c <= end && c - start < 2048; c++, dst++) {
            const key = c.toString(16).toUpperCase().padStart(padLen, "0");
            map[key] = String.fromCharCode(dst);
          }
        }
      }
    }
    return map;
  }

  function decodePdfHexString(hex, cmap) {
    const clean = hex.replace(/\s+/g, "").toUpperCase();
    if (!clean) return "";
    if (cmap && Object.keys(cmap).length > 0) {
      // Coba 4-hex CID dulu, lalu 2-hex
      const sampleKeyLen = Object.keys(cmap)[0].length;
      const step = sampleKeyLen === 2 ? 2 : 4;
      let out = "";
      let matchedAny = false;
      for (let i = 0; i < clean.length; i += step) {
        const k = clean.slice(i, i + step);
        if (cmap[k] !== undefined) {
          out += cmap[k];
          matchedAny = true;
        } else if (k.length === 4) {
          out += String.fromCharCode(parseInt(k, 16));
        } else if (k.length === 2) {
          out += String.fromCharCode(parseInt(k, 16));
        }
      }
      if (matchedAny) return out;
    }
    let out = "";
    const step = clean.length >= 4 && clean.slice(0, 2) === "00" ? 4 : 2;
    for (let i = 0; i < clean.length; i += step) {
      const code = parseInt(clean.slice(i, i + step), 16);
      if (code >= 32 && code !== 127) out += String.fromCharCode(code);
    }
    return out;
  }

  function extractTextFromPdfStream(content, globalCmap) {
    const lines = [];
    let currentLine = "";
    const btBlocks = content.matchAll(/BT([\s\S]*?)ET/g);

    for (const blk of btBlocks) {
      const body = blk[1];
      // Tokenize strings (...), hex <...>, arrays [...], and operators Td/TD/Tm/T*/Tj/TJ
      let i = 0;
      const tokens = [];
      while (i < body.length) {
        const ch = body[i];
        if (/\s/.test(ch)) {
          i++;
          continue;
        }
        if (ch === "(") {
          let depth = 1;
          let j = i + 1;
          while (j < body.length && depth > 0) {
            if (body[j] === "\\") j += 2;
            else {
              if (body[j] === "(") depth++;
              else if (body[j] === ")") depth--;
              j++;
            }
          }
          tokens.push({ type: "str", val: decodePdfLiteralString(body.slice(i + 1, j - 1)) });
          i = j;
        } else if (ch === "<" && body[i + 1] !== "<") {
          const end = body.indexOf(">", i + 1);
          if (end < 0) break;
          tokens.push({ type: "hex", val: body.slice(i + 1, end) });
          i = end + 1;
        } else if (ch === "[") {
          let depth = 1;
          let j = i + 1;
          while (j < body.length && depth > 0) {
            if (body[j] === "(") {
              j++;
              while (j < body.length) {
                if (body[j] === "\\") j += 2;
                else if (body[j] === ")") { j++; break; }
                else j++;
              }
            } else {
              if (body[j] === "[") depth++;
              else if (body[j] === "]") depth--;
              j++;
            }
          }
          tokens.push({ type: "arr", val: body.slice(i + 1, j - 1) });
          i = j;
        } else {
          let j = i;
          while (j < body.length && !/[\s()<>[\]]/.test(body[j])) j++;
          tokens.push({ type: "op", val: body.slice(i, j) });
          i = j;
        }
      }

      for (let t = 0; t < tokens.length; t++) {
        const tk = tokens[t];
        if (tk.type !== "op") continue;
        if (tk.val === "T*" || tk.val === "Td" || tk.val === "TD" || tk.val === "Tm") {
          let shouldBreak = tk.val === "T*";
          if ((tk.val === "Td" || tk.val === "TD") && t >= 1) {
            const dy = parseFloat(tokens[t - 1].val);
            if (!Number.isNaN(dy) && Math.abs(dy) > 1) shouldBreak = true;
          }
          if (tk.val === "Tm") shouldBreak = true;
          if (shouldBreak && currentLine.trim()) {
            lines.push(currentLine.trim());
            currentLine = "";
          }
        } else if (tk.val === "Tj" || tk.val === "'" || tk.val === '"') {
          if (tk.val !== "Tj" && currentLine.trim()) {
            lines.push(currentLine.trim());
            currentLine = "";
          }
          const prev = tokens[t - 1];
          if (prev) {
            if (prev.type === "str") currentLine += prev.val;
            else if (prev.type === "hex") currentLine += decodePdfHexString(prev.val, globalCmap);
          }
        } else if (tk.val === "TJ") {
          const prev = tokens[t - 1];
          if (prev && prev.type === "arr") {
            const inner = prev.val;
            let k = 0;
            while (k < inner.length) {
              if (inner[k] === "(") {
                let depth = 1;
                let j = k + 1;
                while (j < inner.length && depth > 0) {
                  if (inner[j] === "\\") j += 2;
                  else {
                    if (inner[j] === "(") depth++;
                    else if (inner[j] === ")") depth--;
                    j++;
                  }
                }
                currentLine += decodePdfLiteralString(inner.slice(k + 1, j - 1));
                k = j;
              } else if (inner[k] === "<") {
                const end = inner.indexOf(">", k + 1);
                if (end < 0) break;
                currentLine += decodePdfHexString(inner.slice(k + 1, end), globalCmap);
                k = end + 1;
              } else if (inner[k] === "-" || /\d/.test(inner[k])) {
                let j = k + 1;
                while (j < inner.length && /[\d.]/.test(inner[j])) j++;
                const num = parseFloat(inner.slice(k, j));
                if (!Number.isNaN(num) && num < -180) currentLine += " ";
                k = j;
              } else {
                k++;
              }
            }
          }
        }
      }
      if (currentLine.trim()) {
        lines.push(currentLine.trim());
        currentLine = "";
      }
    }
    return lines.join("\n");
  }

  async function extractTextFromPdf(arrayBuffer) {
    const u8 = new Uint8Array(arrayBuffer);
    const latin1 = new TextDecoder("latin1").decode(u8);
    const streams = [];

    // Locate all << ... >> stream ... endstream blocks
    const streamRegex = /<<([\s\S]*?)>>\s*stream\r?\n/g;
    let match;
    while ((match = streamRegex.exec(latin1)) !== null) {
      const dict = match[1];
      const start = match.index + match[0].length;
      const end = latin1.indexOf("endstream", start);
      if (end < 0) continue;

      // Trim trailing \r\n before endstream
      let actualEnd = end;
      if (u8[actualEnd - 1] === 0x0a) actualEnd--;
      if (u8[actualEnd - 1] === 0x0d) actualEnd--;

      const rawBytes = u8.subarray(start, actualEnd);
      let decodedStr = "";
      try {
        if (/\/FlateDecode/i.test(dict)) {
          const decomp = await inflateZlib(rawBytes);
          decodedStr = new TextDecoder("latin1").decode(decomp);
        } else if (!/\/Filter/i.test(dict)) {
          decodedStr = new TextDecoder("latin1").decode(rawBytes);
        }
      } catch (_) {
        continue;
      }
      if (decodedStr) streams.push(decodedStr);
    }

    // Build combined ToUnicode CMap across streams
    const globalCmap = {};
    streams.forEach((s) => {
      if (s.includes("begincmap") || s.includes("beginbfchar") || s.includes("beginbfrange")) {
        Object.assign(globalCmap, parseToUnicodeCMap(s));
      }
    });

    const pagesText = [];
    streams.forEach((s) => {
      if (s.includes("BT") && s.includes("ET")) {
        const txt = extractTextFromPdfStream(s, globalCmap);
        if (txt.trim()) pagesText.push(txt);
      }
    });

    return pagesText
      .join("\n")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  // ---------------- SMART QUESTION PARSER ----------------
  function splitInlineOptions(line) {
    // Memisahkan baris yang memuat beberapa opsi sekaligus, misal: "A. Satu   B. Dua   C. Tiga   D. Empat"
    return line.replace(/\s+(?=(\*?\s*[A-Da-d][\.\)]))/g, "\n");
  }

  function extractAnswerKeySection(lines) {
    const keyMap = {};
    let keySectionIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (/^(kunci\s*jawaban|kunci|jawaban\s*benar)\s*:?\s*$/i.test(lines[i].trim())) {
        keySectionIdx = i;
        break;
      }
    }
    if (keySectionIdx === -1) return { bodyLines: lines, keyMap };

    const bodyLines = lines.slice(0, keySectionIdx);
    const tailLines = lines.slice(keySectionIdx + 1);
    tailLines.forEach((ln) => {
      // Mendukung banyak pasangan dalam 1 baris atau per baris: "1. B  2. A" atau "1. Muhammad SAW"
      const multi = ln.match(/(\d+)\s*[\.\):\-]\s*([A-Da-d])\b(?=\s+\d+[\.\):\-]|\s*$)/g);
      if (multi && multi.length > 1) {
        multi.forEach((pair) => {
          const m = pair.match(/^(\d+)\s*[\.\):\-]\s*(.+)$/);
          if (m) keyMap[m[1]] = m[2].trim();
        });
      } else {
        const m = ln.match(/^(\d+)\s*[\.\):\-]\s*(.+)$/);
        if (m) keyMap[m[1]] = m[2].trim();
      }
    });
    return { bodyLines, keyMap };
  }

  function parseQuestionsFromText(rawText, targetGrade = 1) {
    const normalizedLines = String(rawText || "")
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    const { bodyLines, keyMap } = extractAnswerKeySection(normalizedLines);

    // Kelompokkan baris menjadi blok soal berdasarkan nomor soal: "1.", "1)", "No. 1", "Soal 1:"
    const blocks = [];
    let current = null;

    bodyLines.forEach((line) => {
      const qStart = line.match(/^(?:(?:no\.?|soal)\s*)?(\d{1,3})\s*[\.\):]\s*(.+)$/i);
      if (qStart && !/^[A-Da-d][\.\)]/.test(line)) {
        if (current) blocks.push(current);
        current = { num: qStart[1], lines: [qStart[2].trim()] };
      } else if (current) {
        current.lines.push(line);
      }
    });
    if (current) blocks.push(current);

    const parsed = blocks.map((blk, idx) => {
      const expandedLines = [];
      blk.lines.forEach((ln) => {
        splitInlineOptions(ln)
          .split("\n")
          .forEach((sub) => {
            const t = sub.trim();
            if (t) expandedLines.push(t);
          });
      });

      const questionLines = [];
      const options = {};
      let inlineKey = "";
      let explicitType = "";

      expandedLines.forEach((ln) => {
        const keyMatch = ln.match(/^(?:kunci\s*jawaban|kunci|jawaban|jawab|kj)\s*[:=\-]\s*(.+)$/i);
        if (keyMatch) {
          inlineKey = keyMatch[1].trim();
          return;
        }
        const typeMatch = ln.match(/^(?:jenis|tipe)\s*[:=\-]\s*(.+)$/i);
        if (typeMatch) {
          explicitType = typeMatch[1].trim().toLowerCase();
          return;
        }
        const optMatch = ln.match(/^(\*?)\s*([A-Da-d])\s*[\.\)]\s*(.+)$/);
        if (optMatch) {
          const isStar = optMatch[1] === "*";
          const letter = optMatch[2].toUpperCase();
          let val = optMatch[3].trim();
          if (/\((?:benar|kunci|\*)\)\s*$/i.test(val) || /\*\s*$/.test(val)) {
            val = val.replace(/\s*(?:\((?:benar|kunci|\*)\)|\*)\s*$/i, "").trim();
            inlineKey = letter;
          }
          if (isStar) inlineKey = letter;
          options[letter] = val;
          return;
        }
        if (Object.keys(options).length === 0) {
          questionLines.push(ln);
        }
      });

      const text = questionLines.join(" ").trim();
      let answerKey = inlineKey || keyMap[blk.num] || "";

      // Tentukan jenis soal otomatis
      const optCount = Object.keys(options).length;
      let type = "isian";
      if (explicitType.includes("benar") || explicitType === "bs") {
        type = "bs";
      } else if (optCount >= 2) {
        // Cek apakah opsinya hanya Benar / Salah
        const optVals = Object.values(options).map((v) => v.toLowerCase());
        if (optCount === 2 && optVals.includes("benar") && optVals.includes("salah")) {
          type = "bs";
          if (answerKey && options[answerKey.toUpperCase()]) {
            answerKey = options[answerKey.toUpperCase()];
          }
        } else {
          type = "pg";
        }
      } else if (/^(benar|salah|b|s)$/i.test(answerKey) && /benar\s*\/\s*salah|\(b\/s\)/i.test(text)) {
        type = "bs";
      } else if (/^(benar|salah)$/i.test(answerKey)) {
        type = "bs";
      }

      if (type === "pg") {
        const cleanKey = answerKey.replace(/[^A-Da-d]/g, "").toUpperCase();
        answerKey = cleanKey.length === 1 ? cleanKey : answerKey.toUpperCase().slice(0, 1);
        if (!["A", "B", "C", "D"].includes(answerKey)) answerKey = "";
      } else if (type === "bs") {
        if (/^(b|benar)$/i.test(answerKey)) answerKey = "Benar";
        else if (/^(s|salah)$/i.test(answerKey)) answerKey = "Salah";
      }

      return {
        tempId: "imp-" + (idx + 1),
        selected: true,
        grade: Number(targetGrade) || 1,
        type,
        text,
        options:
          type === "pg"
            ? {
                A: options.A || "",
                B: options.B || "",
                C: options.C || "",
                D: options.D || ""
              }
            : type === "bs"
            ? { B: "Benar", S: "Salah" }
            : {},
        answerKey
      };
    });

    return parsed.filter((q) => q.text.length > 0);
  }

  async function extractDocumentText(file) {
    const name = file.name.toLowerCase();
    const buf = await file.arrayBuffer();

    if (name.endsWith(".txt")) {
      return new TextDecoder("utf-8").decode(buf);
    }

    if (name.endsWith(".docx")) {
      try {
        return await extractTextFromDocx(buf);
      } catch (err) {
        if (global.ETestDB && global.ETestDB.getMode() === "server") {
          return global.ETestDB.parseDocumentOnServer(file.name, buf);
        }
        throw err;
      }
    }

    if (name.endsWith(".doc")) {
      if (global.ETestDB && global.ETestDB.getMode() === "server") {
        return global.ETestDB.parseDocumentOnServer(file.name, buf);
      }
      throw new Error("Format .doc lama membutuhkan mode server lokal. Simpan ulang file sebagai .docx atau jalankan lewat Jalankan-ETEST-PAI-SD.bat.");
    }

    if (name.endsWith(".pdf")) {
      let text = "";
      try {
        text = await extractTextFromPdf(buf);
      } catch (_) {}

      // Jika hasil ekstraksi JS terlalu sedikit dan server lokal aktif, coba fallback lewat Word COM di server
      if ((!text || text.trim().length < 25) && global.ETestDB && global.ETestDB.getMode() === "server") {
        try {
          const srvText = await global.ETestDB.parseDocumentOnServer(file.name, buf);
          if (srvText && srvText.trim().length > text.trim().length) {
            text = srvText;
          }
        } catch (_) {}
      }
      return text;
    }

    throw new Error("Format file tidak didukung. Gunakan file Word (.docx / .doc), PDF (.pdf), atau Teks (.txt).");
  }

  function downloadSampleWordTemplate() {
    const htmlDoc = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>Template Soal E-TEST PAI SD</title></head>
<body style="font-family: Calibri, sans-serif; font-size: 11pt; line-height: 1.5;">
<h2>CONTOH FORMAT SOAL E-TEST PAI SD (SD NEGERI 1 CINEUMBEUY)</h2>
<p>Petunjuk: Anda dapat menulis soal langsung di Microsoft Word (lalu simpan sebagai .docx atau .pdf) dengan format seperti contoh di bawah ini.</p>
<hr/>
<p>1. Sebelum memulai belajar, umat Islam dianjurkan membaca ....<br/>
A. Hamdalah<br/>
B. Basmalah<br/>
C. Takbir<br/>
D. Istighfar<br/>
Kunci: B</p>

<p>2. Kitab suci umat Islam yang diturunkan kepada Nabi Muhammad SAW adalah ....<br/>
A. Al-Qur'an<br/>
B. Injil<br/>
C. Taurat<br/>
D. Zabur<br/>
Kunci: A</p>

<p>3. Mengucapkan Alhamdulillah dilakukan setelah selesai makan dan minum.<br/>
Kunci: Benar</p>

<p>4. Nabi terakhir yang diutus Allah SWT untuk umat Islam adalah Nabi ....<br/>
Kunci: Muhammad, Nabi Muhammad, Muhammad SAW</p>
</body>
</html>`;

    const blob = new Blob([htmlDoc], { type: "application/msword" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "Template-Soal-ETEST-PAI-SD.doc";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  global.ETestImporter = {
    extractDocumentText,
    parseQuestionsFromText,
    downloadSampleWordTemplate
  };
})(window);
