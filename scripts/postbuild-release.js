import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import dotenv from 'dotenv';

// archiver v5 is CommonJS
const require = createRequire(import.meta.url);
const archiver = require('archiver');

// Register ZipCrypto password-encrypted ZIP format (Standard Windows compatibility)
archiver.registerFormat('zip-encryptable', require('archiver-zip-encryptable'));

// Load .env environment variables
dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ZIP_PASSWORD = 'marhsoft';
const DEFAULT_R2_ACCOUNT_ID = 'df18ad3c6043b22659deae722cdc67b7';
const DEFAULT_R2_BUCKET_NAME = 'marhhub-update';
const PUBLIC_DOWNLOAD_BASE_URL = 'https://marhhub-update.marh-sw.com';

/**
 * Packages an executable as a `.abc` file inside a ZipCrypto password-protected ZIP.
 * @param {string} exePath - Source executable path
 * @param {string} abcFileName - Inner filename inside ZIP (e.g. marhhub.abc)
 * @param {string} zipPath - Output ZIP file path
 * @returns {Promise<void>}
 */
function createPasswordZip(exePath, abcFileName, zipPath) {
    return new Promise((resolve, reject) => {
        const output = fs.createWriteStream(zipPath);
        const archive = archiver('zip-encryptable', {
            zlib: { level: 9 },
            forceLocalTime: true,
            password: ZIP_PASSWORD
        });

        output.on('close', () => {
            console.log(`📦 ZIP 생성 완료: ${path.basename(zipPath)} (${(archive.pointer() / 1024 / 1024).toFixed(1)} MB)`);
            resolve();
        });

        archive.on('error', (err) => {
            reject(err);
        });

        archive.pipe(output);
        archive.file(exePath, { name: abcFileName });
        archive.finalize();
    });
}

async function run() {
    console.log('🚀 MarhHub 빌드 완료 후 암호화 ZIP 생성 및 Cloudflare R2 업로드 시작...');

    // 1. Read app name & version from tauri.conf.json
    const tauriConfPath = path.resolve(__dirname, '../src-tauri/tauri.conf.json');
    const tauriConf = JSON.parse(fs.readFileSync(tauriConfPath, 'utf8'));
    const version = tauriConf.version;
    const productName = tauriConf.productName || 'MarhHub';

    // 2. Locate NSIS installer & portable executable
    const installerFileName = `${productName}_${version}_x64-setup.exe`;
    const bundleDir = path.resolve(__dirname, '../src-tauri/target/release/bundle/nsis');
    const installerPath = path.join(bundleDir, installerFileName);
    const sigPath = `${installerPath}.sig`;

    const releaseDir = path.resolve(__dirname, '../src-tauri/target/release');
    const portableCandidates = [
        path.join(releaseDir, `${productName}.exe`),
        path.join(releaseDir, `${productName.toLowerCase()}.exe`)
    ];
    const portableExePath = portableCandidates.find((p) => fs.existsSync(p));

    if (!fs.existsSync(installerPath)) {
        console.error('❌ 인스톨러 빌드 결과물을 찾을 수 없습니다:', installerPath);
        process.exit(1);
    }
    if (!portableExePath) {
        console.error('❌ 포터블 exe를 찾을 수 없습니다:', portableCandidates.join(' | '));
        process.exit(1);
    }

    // 3. Read updater signature if present
    const signature = fs.existsSync(sigPath)
        ? fs.readFileSync(sigPath, 'utf8').trim()
        : '';
    if (!signature) {
        console.warn('⚠️ .sig 서명 파일이 없어 signature 없이 update.json을 생성합니다.');
    }

    // 4. Create password-protected ZIP (password: marhsoft)
    const baseName = productName.toLowerCase(); // 'marhhub'
    const abcFileName = `${baseName}.abc`;
    const zipFileName = `${baseName}_${version}.zip`;
    const zipPath = path.join(releaseDir, zipFileName);

    console.log(`🔒 암호화 ZIP 생성 중: ${path.basename(portableExePath)} → ${abcFileName} (ZIP: ${zipFileName})`);
    await createPasswordZip(portableExePath, abcFileName, zipPath);

    // 5. Build marhhub-update.json manifest
    const releaseHistoryPath = path.resolve(__dirname, '../release-history.json');
    let englishNotes = `MarhHub Version ${version} Released!`;
    if (fs.existsSync(releaseHistoryPath)) {
        const history = JSON.parse(fs.readFileSync(releaseHistoryPath, 'utf8'));
        if (history.length > 0 && history[0].version === version && Array.isArray(history[0].notes?.en)) {
            englishNotes = history[0].notes.en.join('\n');
        }
    }

    const updateJson = {
        version,
        notes: englishNotes,
        pub_date: new Date().toISOString(),
        platforms: {
            'windows-x86_64': {
                signature,
                url: `${PUBLIC_DOWNLOAD_BASE_URL}/${installerFileName}`
            }
        },
        download: {
            installer_url: `${PUBLIC_DOWNLOAD_BASE_URL}/${installerFileName}`,
            installer_filename: installerFileName,
            zip_url: `${PUBLIC_DOWNLOAD_BASE_URL}/${zipFileName}`,
            zip_filename: zipFileName,
            inner_filename: abcFileName,
            password_hint: 'The ZIP file is password-protected.'
        }
    };

    // Write local copy in target/release
    const localReleaseManifest = path.join(releaseDir, 'marhhub-update.json');
    fs.writeFileSync(localReleaseManifest, JSON.stringify(updateJson, null, 2));

    // Sync to local homepage folder if present
    const localHomepageUpdateJson = path.resolve(
        __dirname,
        '../../../HOMEPAGE/marh-software/homepage-files/marhhub-update.json'
    );
    const localHomepageHistoryJson = path.resolve(
        __dirname,
        '../../../HOMEPAGE/marh-software/homepage-files/marhhub-release-history.json'
    );
    if (fs.existsSync(path.dirname(localHomepageUpdateJson))) {
        fs.writeFileSync(localHomepageUpdateJson, JSON.stringify(updateJson, null, 2));
        console.log('✅ 로컬 marhhub-update.json 갱신 완료');
        if (fs.existsSync(releaseHistoryPath)) {
            fs.copyFileSync(releaseHistoryPath, localHomepageHistoryJson);
            console.log('✅ 로컬 marhhub-release-history.json 갱신 완료');
        }
    }

    // 6. Upload to Cloudflare R2
    const accountId = process.env.R2_ACCOUNT_ID || DEFAULT_R2_ACCOUNT_ID;
    const bucketName = process.env.R2_BUCKET_NAME || DEFAULT_R2_BUCKET_NAME;
    const accessKeyId = process.env.R2_ACCESS_KEY_ID;
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;

    if (accountId && accessKeyId && secretAccessKey && bucketName) {
        const s3 = new S3Client({
            region: 'auto',
            endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
            credentials: { accessKeyId, secretAccessKey }
        });

        try {
            // Upload NSIS installer .exe
            console.log(`☁️ Cloudflare R2 (${bucketName})에 ${installerFileName} 업로드 중...`);
            await s3.send(new PutObjectCommand({
                Bucket: bucketName,
                Key: installerFileName,
                Body: fs.createReadStream(installerPath),
                ContentType: 'application/x-msdownload'
            }));

            // Upload password-protected .zip
            console.log(`☁️ Cloudflare R2 (${bucketName})에 ${zipFileName} 업로드 중...`);
            await s3.send(new PutObjectCommand({
                Bucket: bucketName,
                Key: zipFileName,
                Body: fs.createReadStream(zipPath),
                ContentType: 'application/zip'
            }));

            // Upload marhhub-update.json
            console.log(`☁️ Cloudflare R2 (${bucketName})에 marhhub-update.json 업로드 중...`);
            await s3.send(new PutObjectCommand({
                Bucket: bucketName,
                Key: 'marhhub-update.json',
                Body: JSON.stringify(updateJson, null, 2),
                ContentType: 'application/json'
            }));

            console.log(`\n🎉 MarhHub v${version} 릴리즈 업로드 완료!`);
            console.log(` - Installer : ${PUBLIC_DOWNLOAD_BASE_URL}/${installerFileName}`);
            console.log(` - ZIP (pw)  : ${PUBLIC_DOWNLOAD_BASE_URL}/${zipFileName}`);
            console.log(` - Manifest  : ${PUBLIC_DOWNLOAD_BASE_URL}/marhhub-update.json`);
        } catch (err) {
            console.error('❌ Cloudflare R2 업로드 중 오류 발생:', err);
            process.exit(1);
        }
    } else {
        console.log('⚠️ .env에 R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY가 설정되지 않아 업로드를 건너뜁니다.');
        console.log('   .env.example 파일을 참고하여 .env 파일을 생성해 주세요.');
    }
}

run();
