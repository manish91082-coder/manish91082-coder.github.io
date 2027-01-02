# Local staging OCR assets

These static assets are lazy-loaded when a staging Producer chooses to read a fictional example photo. The engine worker and both language models load from the same marketplace origin. The app supplies decoded pixels to the local worker and keeps only the text explicitly added to the draft.

- Tesseract.js 6.0.1 browser and worker bundles, obtained from the npm package `tesseract.js@6.0.1`. Package integrity `sha512-/sPvMvrCtgxnNRCjbTYbr7BRu0yfWDsMZQ2a/T5aN/L1t8wUQN6tTWv6p6FwzpoEBA0jrN2UD2SX4QQFRdoDbA==`.
- Tesseract.js Core 6.0.0 portable LSTM core, obtained from `tesseract.js-core@6.0.0`. Package integrity `sha512-1Qncm/9oKM7xgrQXZXNB+NRh19qiXGhxlrR8EwFbK5SaUbPZnS5OMtP/ghtqfd23hsr1ZvZbZjeuAGcMxd/ooA==`.
- Hindi and English data from [Tesseract tessdata_fast](https://github.com/tesseract-ocr/tessdata_fast/tree/87416418657359cb625c412a48b6e1d6d41c29bd), compressed locally with `gzip -n`.

| Runtime asset | SHA-256 |
|---|---|
| `tesseract.min.js` | `10fff78484067759c43028a02a72d76d0b90eb17302bb23b58a9ec5410bc928b` |
| `worker.min.js` | `38645599043239c0eb6db08a6504a92dcdc292200535f3e9339cd77c4443b842` |
| `tesseract-core-lstm.wasm.js` | `775a35df6f2ae100e02609443e6bd5cafcd07983dd6175454ca4a432a7730687` |
| `hin.traineddata.gz` | `36fb992084e93d268f9bb3a84eb4578a9c76c22533a6829d5e20ad5bf9933cb4` |
| `eng.traineddata.gz` | `4c2eca50c078bff5714711eec96f229a5ee4d1eeae063bb67409a0e214d6e376` |

The listed licence and bundle notice files are from the upstream distributions. `tesseract.min.js`, `worker.min.js` and `tesseract-core-lstm.wasm.js` are unmodified upstream build artifacts. The staged first load is approximately 6.8 MiB before transfer compression.
