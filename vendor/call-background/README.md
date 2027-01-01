Files for the background picker in video calls (`src/lib/callBackground.js`), copied to `/call-background/` by `vite.config.js`.

- `selfie_segmenter.tflite`: Google MediaPipe's selfie segmenter, from `storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/`. Apache License 2.0, as its model card says. It tells a person from what's behind them, on their own device.
- `*.jpg`: VolunTrack's own drawings.
