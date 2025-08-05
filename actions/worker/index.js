'use strict'

const { worker, SourceCorruptError } = require('@adobe/asset-compute-sdk')
const fs = require('fs').promises
const { createC2pa, ManifestBuilder, SigningAlgorithm } = require('c2pa-node')
const { readFile } = require('node:fs/promises');
const fetch = require('node-fetch');

function createRemoteSigner() {
  return {
    type: 'remote',
    async reserveSize() {
      const url = `https://my.signing.service/box-size`;
      const res = await fetch(url);
      const data = await res.json();
      return data.boxSize;
    },
    async sign({ reserveSize, toBeSigned }) {
      const url = `https://my.signing.service/sign?boxSize=${reserveSize}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
        },
        body: toBeSigned,
      });
      return res.buffer();
    },
  };
}

// create a local signer
async function createLocalSigner() {
  // Using sample certificate files created for testing
  const [certificate, privateKey] = await Promise.all([
    readFile('./certs/certificate.pem'),
    readFile('./certs/private-key.pem'),
  ]);

  return {
    type: 'local',
    certificate,
    privateKey,
    algorithm: SigningAlgorithm.ES256,
    tsaUrl: 'http://timestamp.digicert.com',
  };
}

async function sign(asset, manifest, useLocalSigner = false) {
  const signer = useLocalSigner ? await createLocalSigner() : createRemoteSigner();
  const c2pa = createC2pa({
    signer,
  });

  const { signedAsset, signedManifest } = await c2pa.sign({
    asset,
    manifest,
  });
  
  return { signedAsset, signedManifest };
}

async function read(path, mimeType) {
  const c2pa = createC2pa();
  const buffer = await readFile(path);
  const result = await c2pa.read({ buffer, mimeType });

  if (result) {
    const { active_manifest } = result;
    console.log(active_manifest);
  } else {
    console.log('No claim found');
  }
}

exports.main = worker(async (source, rendition) => {
  // Example of how to throw a standard asset compute error
  // if e.g. the file is empty or broken.
  const stats = await fs.stat(source.path)
  if (stats.size === 0) {
    throw new SourceCorruptError('source file is empty')
  }

  console.log('Processing file:', source.name);
  console.log('File size:', stats.size);
  console.log('MIME type:', source.mimeType);

  // Read C2PA data from the source file
  try {
    await read(source.path, source.mimeType || 'image/jpeg');
  } catch (error) {
    console.error('Error reading C2PA data:', error);
  }

  // Sign the asset with C2PA manifest
  try {
    const buffer = await readFile(source.path);
    const asset = { buffer, mimeType: source.mimeType || 'image/jpeg' };

    const manifest = new ManifestBuilder(
      {
        claim_generator: 'htx-cai-asset-compute/1.0.0',
        format: source.mimeType || 'image/jpeg',
        title: source.name || 'signed-asset',
        assertions: [
          {
            label: 'c2pa.actions',
            data: {
              actions: [
                {
                  action: 'c2pa.created',
                },
              ],
            },
          },
          {
            label: 'com.custom.my-assertion',
            data: {
              description: 'My custom test assertion',
              version: '1.0.0',
            },
          },
        ],
      },
      { vendor: 'cai' },
    );

    // Use local signer by default, can be configured via rendition.instructions
    const useLocalSigner = rendition.instructions?.useLocalSigner ?? true;
    const { signedAsset } = await sign(asset, manifest, useLocalSigner);
    
    // Write the signed asset to the rendition
    await fs.writeFile(rendition.path, signedAsset.buffer);
    
    console.log('Asset signed successfully with C2PA manifest');
  } catch (error) {
    console.error('Error signing asset:', error);
    // Fallback to copying the original file if signing fails
    await fs.copyFile(source.path, rendition.path);
  }

  console.log('File processed successfully');

  // Tip: custom worker parameters are available in rendition.instructions
})
