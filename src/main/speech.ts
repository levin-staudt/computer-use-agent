// Run inference off the UI thread. Only the model is downloaded, audio stays on-device.
import { parentPort, workerData } from 'node:worker_threads'
import { pipeline, env } from '@huggingface/transformers'
env.cacheDir = workerData.cache
env.allowLocalModels = false
async function load() {
  const transcribe = await pipeline('automatic-speech-recognition', 'onnx-community/whisper-tiny', {
    dtype: 'q8',
    device: 'cpu',
  })
  parentPort!.on('message', async (audio: Float32Array) => {
    try {
      const result = await transcribe(audio, { language: 'german', task: 'transcribe' })
      parentPort!.postMessage((Array.isArray(result) ? result[0] : result).text.trim())
    } catch {
      parentPort!.postMessage('')
    }
  })
}
void load().catch(() => parentPort!.postMessage(''))
