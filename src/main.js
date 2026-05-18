import { createFFmpeg, fetchFile } from '@ffmpeg/ffmpeg';
import RNNoise from 'rnnoise-wasm';

const ffmpeg = createFFmpeg({ log: true });
let rnnoise;

(async () => {
  await ffmpeg.load();
  rnnoise = await RNNoise.create();
})();

const video = document.getElementById('video-input');

video.addEventListener('change', async () => {
  if (video.files.length === 0) {
    alert('Please select a video file first!');
    return;
  }

  const videoFile = video.files[0];

  ffmpeg.FS('writeFile', 'input.mp4', await fetchFile(videoFile));

  // Extract as raw PCM float32, 48kHz, mono
  await ffmpeg.run('-i', 'input.mp4', '-vn', '-ar', '48000', '-ac', '1', '-f', 'f32le', 'audio.pcm');

  const pcmData = ffmpeg.FS('readFile', 'audio.pcm');
  const audioBuffer = new Float32Array(pcmData.buffer);

  // Denoise
  const frameSize = 480;
  const denoised = new Float32Array(audioBuffer.length);

  for (let i = 0; i < audioBuffer.length; i += frameSize) {
    const frame = audioBuffer.subarray(i, i + frameSize);
    const paddedFrame = new Float32Array(frameSize);
    paddedFrame.set(frame);
    rnnoise.processFrame(paddedFrame, denoised.subarray(i, i + frameSize));
  }

  rnnoise.destroy();

  // Write denoised PCM back
  ffmpeg.FS('writeFile', 'denoised.pcm', new Uint8Array(denoised.buffer));

  // Merge enhanced audio with original video
  await ffmpeg.run(
    '-i', 'input.mp4',
    '-f', 'f32le', '-ar', '48000', '-ac', '1', '-i', 'denoised.pcm',
    '-map', '0:v', '-map', '1:a',
    '-c:v', 'copy', '-shortest',
    'output.mp4'
  );

  const outputData = ffmpeg.FS('readFile', 'output.mp4');
  const url = URL.createObjectURL(new Blob([outputData.buffer], { type: 'video/mp4' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'enhanced_video.mp4';
  a.click();
});