package com.luminapro.studio;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AppCompatActivity;

import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.segmentation.Segmentation;
import com.google.mlkit.vision.segmentation.SegmentationMask;
import com.google.mlkit.vision.segmentation.Segmenter;
import com.google.mlkit.vision.segmentation.selfie.SelfieSegmenterOptions;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.util.concurrent.TimeUnit;

public class MainActivity extends AppCompatActivity {

    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private long lastBackPressTime = 0L;
    private Segmenter portraitSegmenter;

    // Streaming export state (eliminates WebView IPC size limit & OOM crashes on Original Quality)
    private File pendingTempFile;
    private BufferedOutputStream pendingStream;
    private String pendingFileName;
    private String pendingMimeType;

    private final ActivityResultLauncher<Intent> filePickerLauncher =
            registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
                if (filePathCallback == null) return;
                Uri[] results = null;
                if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
                    Intent data = result.getData();
                    if (data.getData() != null) {
                        results = new Uri[]{data.getData()};
                    } else if (data.getClipData() != null && data.getClipData().getItemCount() > 0) {
                        results = new Uri[]{data.getClipData().getItemAt(0).getUri()};
                    }
                }
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            });

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        getWindow().setStatusBarColor(Color.parseColor("#050507"));
        getWindow().setNavigationBarColor(Color.parseColor("#050507"));

        // Initialize Native Offline Google ML Kit Selfie/Person Segmenter (High-Accuracy Single-Image Mode)
        SelfieSegmenterOptions segOptions = new SelfieSegmenterOptions.Builder()
                .setDetectorMode(SelfieSegmenterOptions.SINGLE_IMAGE_MODE)
                .build();
        portraitSegmenter = Segmentation.getClient(segOptions);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#050507"));
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setAllowFileAccessFromFileURLs(true);
        settings.setAllowUniversalAccessFromFileURLs(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        webView.addJavascriptInterface(new AndroidBridge(), "AndroidBridge");
        webView.setWebViewClient(new WebViewClient());

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(
                    WebView view,
                    ValueCallback<Uri[]> callback,
                    FileChooserParams fileChooserParams
            ) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;

                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("image/*");

                try {
                    filePickerLauncher.launch(Intent.createChooser(intent, "Select Photo"));
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    Toast.makeText(MainActivity.this, "Cannot open gallery", Toast.LENGTH_SHORT).show();
                    return false;
                }
            }
        });

        webView.loadUrl("file:///android_asset/www/index.html");

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                webView.evaluateJavascript(
                        "(function(){ return window.__luminaHandleBack ? window.__luminaHandleBack() : false; })()",
                        val -> {
                            if ("true".equals(val)) {
                                return;
                            }
                            long now = System.currentTimeMillis();
                            if (now - lastBackPressTime < 2000) {
                                finish();
                            } else {
                                lastBackPressTime = now;
                                Toast.makeText(MainActivity.this, "Press back again to exit", Toast.LENGTH_SHORT).show();
                            }
                        }
                );
            }
        });
    }

    private void cleanupPendingExport() {
        try {
            if (pendingStream != null) {
                pendingStream.close();
            }
        } catch (Exception ignored) {
        }
        pendingStream = null;
        if (pendingTempFile != null && pendingTempFile.exists()) {
            //noinspection ResultOfMethodCallIgnored
            pendingTempFile.delete();
        }
        pendingTempFile = null;
    }

    private void copyFileToStream(File src, OutputStream dst) throws Exception {
        byte[] buffer = new byte[64 * 1024];
        try (InputStream in = new BufferedInputStream(new FileInputStream(src))) {
            int read;
            while ((read = in.read(buffer)) != -1) {
                dst.write(buffer, 0, read);
            }
            dst.flush();
        }
    }

    public class AndroidBridge {

        @JavascriptInterface
        public String segmentPortrait(String base64Image) {
            Bitmap srcBmp = null;
            Bitmap maskBmp = null;
            try {
                String clean = base64Image;
                int comma = base64Image.indexOf(',');
                if (comma >= 0) {
                    clean = base64Image.substring(comma + 1);
                }
                byte[] imgBytes = Base64.decode(clean, Base64.DEFAULT);
                srcBmp = BitmapFactory.decodeByteArray(imgBytes, 0, imgBytes.length);
                if (srcBmp == null) {
                    return "ERR: Decode failed";
                }

                InputImage inputImage = InputImage.fromBitmap(srcBmp, 0);
                SegmentationMask segMask = Tasks.await(
                        portraitSegmenter.process(inputImage),
                        15,
                        TimeUnit.SECONDS
                );

                ByteBuffer buf = segMask.getBuffer();
                int mw = segMask.getWidth();
                int mh = segMask.getHeight();
                buf.rewind();

                int total = mw * mh;
                int[] pixels = new int[total];
                for (int i = 0; i < total; i++) {
                    float conf = buf.getFloat();
                    int v = Math.max(0, Math.min(255, Math.round(conf * 255f)));
                    pixels[i] = Color.argb(255, v, v, v);
                }

                maskBmp = Bitmap.createBitmap(pixels, mw, mh, Bitmap.Config.ARGB_8888);
                ByteArrayOutputStream baos = new ByteArrayOutputStream();
                maskBmp.compress(Bitmap.CompressFormat.PNG, 100, baos);
                return "OK:" + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
            } catch (Exception e) {
                return "ERR:" + e.getMessage();
            } finally {
                if (srcBmp != null && !srcBmp.isRecycled()) srcBmp.recycle();
                if (maskBmp != null && !maskBmp.isRecycled()) maskBmp.recycle();
            }
        }

        @JavascriptInterface
        public synchronized String beginSave(String fileName, String mimeType) {
            try {
                cleanupPendingExport();
                pendingFileName = fileName;
                pendingMimeType = mimeType;
                pendingTempFile = new File(getCacheDir(), "lumina_export_" + System.currentTimeMillis() + ".tmp");
                pendingStream = new BufferedOutputStream(new FileOutputStream(pendingTempFile), 64 * 1024);
                return "OK";
            } catch (Exception e) {
                cleanupPendingExport();
                return "ERR: " + e.getMessage();
            }
        }

        @JavascriptInterface
        public synchronized String appendSaveChunk(String base64Chunk) {
            try {
                if (pendingStream == null) return "ERR: Stream not initialized";
                byte[] bytes = Base64.decode(base64Chunk, Base64.DEFAULT);
                pendingStream.write(bytes);
                return "OK";
            } catch (Exception e) {
                cleanupPendingExport();
                return "ERR: " + e.getMessage();
            }
        }

        @JavascriptInterface
        public synchronized String finishSave() {
            try {
                if (pendingStream == null || pendingTempFile == null) {
                    return "ERR: No active export";
                }
                pendingStream.flush();
                pendingStream.close();
                pendingStream = null;

                String savedLocation;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentResolver resolver = getContentResolver();
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, pendingFileName);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, pendingMimeType);
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/LuminaPro");
                    values.put(MediaStore.MediaColumns.IS_PENDING, 1);

                    Uri uri = null;
                    try {
                        uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                    } catch (Exception ignored) {
                        uri = null;
                    }

                    if (uri == null) {
                        values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/LuminaPro");
                        uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                        savedLocation = "Downloads/LuminaPro/" + pendingFileName;
                    } else {
                        savedLocation = "Pictures/LuminaPro/" + pendingFileName;
                    }

                    if (uri == null) {
                        throw new Exception("MediaStore rejected file");
                    }

                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out == null) throw new Exception("Cannot open output stream");
                        copyFileToStream(pendingTempFile, out);
                    }

                    values.clear();
                    values.put(MediaStore.MediaColumns.IS_PENDING, 0);
                    resolver.update(uri, values, null, null);
                } else {
                    File outDir = new File(
                            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES),
                            "LuminaPro"
                    );
                    if (!outDir.exists() && !outDir.mkdirs()) {
                        outDir = getExternalFilesDir(Environment.DIRECTORY_PICTURES);
                    }
                    if (outDir == null) {
                        throw new Exception("Storage unavailable");
                    }
                    File outFile = new File(outDir, pendingFileName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        copyFileToStream(pendingTempFile, fos);
                    }
                    MediaScannerConnection.scanFile(
                            MainActivity.this,
                            new String[]{outFile.getAbsolutePath()},
                            new String[]{pendingMimeType},
                            null
                    );
                    savedLocation = outFile.getAbsolutePath();
                }

                final String msg = "Saved: " + savedLocation;
                runOnUiThread(() -> Toast.makeText(MainActivity.this, msg, Toast.LENGTH_LONG).show());
                return "OK";
            } catch (Exception e) {
                final String err = "Save failed: " + e.getMessage();
                runOnUiThread(() -> Toast.makeText(MainActivity.this, err, Toast.LENGTH_LONG).show());
                return "ERR: " + e.getMessage();
            } finally {
                cleanupPendingExport();
            }
        }

        @JavascriptInterface
        public synchronized void cancelSave() {
            cleanupPendingExport();
        }
    }

    @Override
    protected void onDestroy() {
        cleanupPendingExport();
        if (portraitSegmenter != null) {
            portraitSegmenter.close();
        }
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }
}
