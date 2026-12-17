#include <Accelerate/Accelerate.h>
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

#define BLOCK_SIZE 512
#define TOP_K 20

int main(int argc, char **argv) {
    if (argc != 5) {
        fprintf(stderr, "Usage: %s <vectors.f32> <N> <D> <out.i32>\n", argv[0]);
        return 1;
    }

    const char *in_path = argv[1];
    int N = atoi(argv[2]);
    int D = atoi(argv[3]);
    const char *out_path = argv[4];

    size_t total_floats = (size_t)N * (size_t)D;
    float *V = (float *)malloc(total_floats * sizeof(float));
    if (!V) {
        fprintf(stderr, "Failed to allocate vectors buffer\n");
        return 1;
    }

    FILE *fin = fopen(in_path, "rb");
    if (!fin) {
        fprintf(stderr, "Failed to open %s\n", in_path);
        return 1;
    }
    if (fread(V, sizeof(float), total_floats, fin) != total_floats) {
        fprintf(stderr, "Unexpected EOF reading %s\n", in_path);
        fclose(fin);
        return 1;
    }
    fclose(fin);

    // L2-normalize every vector row in place
    int zero_rows = 0;
    for (int i = 0; i < N; i++) {
        float *row = V + (size_t)i * D;
        double sum = 0.0;
        for (int d = 0; d < D; d++) {
            sum += (double)row[d] * (double)row[d];
        }
        if (sum > 0.0) {
            float inv = (float)(1.0 / sqrt(sum));
            for (int d = 0; d < D; d++) row[d] *= inv;
        } else {
            zero_rows++;
        }
    }
    fprintf(stderr, "Loaded & normalized %d x %d vectors (%d zero rows).\n", N, D, zero_rows);

    float *scores = (float *)malloc((size_t)BLOCK_SIZE * (size_t)N * sizeof(float));
    int32_t *out_indices = (int32_t *)malloc((size_t)N * TOP_K * sizeof(int32_t));
    if (!scores || !out_indices) {
        fprintf(stderr, "Failed to allocate score/output buffers\n");
        return 1;
    }

    for (int start = 0; start < N; start += BLOCK_SIZE) {
        int b = (start + BLOCK_SIZE <= N) ? BLOCK_SIZE : (N - start);

        // scores[b x N] = V[start..start+b, D] * V[0..N, D]^T
        cblas_sgemm(
            CblasRowMajor,
            CblasNoTrans,
            CblasTrans,
            b, N, D,
            1.0f,
            V + (size_t)start * D, D,
            V, D,
            0.0f,
            scores, N
        );

        for (int r = 0; r < b; r++) {
            int global_i = start + r;
            float *row_scores = scores + (size_t)r * N;
            row_scores[global_i] = -2.0f; // exclude self

            float best_scores[TOP_K];
            int32_t best_idx[TOP_K];
            for (int k = 0; k < TOP_K; k++) {
                best_scores[k] = -2.0f;
                best_idx[k] = -1;
            }
            float min_best = -2.0f;

            for (int j = 0; j < N; j++) {
                float s = row_scores[j];
                if (s > min_best) {
                    int pos = TOP_K - 1;
                    while (pos > 0 && s > best_scores[pos - 1]) {
                        best_scores[pos] = best_scores[pos - 1];
                        best_idx[pos] = best_idx[pos - 1];
                        pos--;
                    }
                    best_scores[pos] = s;
                    best_idx[pos] = j;
                    min_best = best_scores[TOP_K - 1];
                }
            }

            int32_t *dst = out_indices + (size_t)global_i * TOP_K;
            for (int k = 0; k < TOP_K; k++) {
                dst[k] = best_idx[k];
            }
        }

        if ((start / BLOCK_SIZE) % 10 == 0 || start + b == N) {
            fprintf(stderr, "  Computed top-%d for %d / %d episodes...\n", TOP_K, start + b, N);
        }
    }

    FILE *fout = fopen(out_path, "wb");
    if (!fout) {
        fprintf(stderr, "Failed to open %s for writing\n", out_path);
        return 1;
    }
    fwrite(out_indices, sizeof(int32_t), (size_t)N * TOP_K, fout);
    fclose(fout);

    free(scores);
    free(out_indices);
    free(V);
    return 0;
}
