#include <cstddef>
#include <cstdint>

#ifdef _WIN32
#define EXPORT extern "C" __declspec(dllexport)
#else
#define EXPORT extern "C" __attribute__((visibility("default")))
#endif

// Numeric, finite-input binary histogram trees. All indices are validated
// when the pinned model is packed by the Python adapter.
EXPORT void facd_raw(const double* x, std::size_t rows, std::size_t features,
                     std::size_t channels, std::size_t trees, std::size_t nodes,
                     const std::int32_t* feature, const double* threshold,
                     const std::int32_t* left, const std::int32_t* right,
                     const std::uint8_t* leaf, const double* value,
                     const double* baseline, double* output) {
    for (std::size_t c = 0; c < channels; ++c) {
        for (std::size_t r = 0; r < rows; ++r) {
            double total = baseline[c];
            for (std::size_t t = 0; t < trees; ++t) {
                const std::size_t base = (c * trees + t) * nodes;
                std::int32_t node = 0;
                while (!leaf[base + node]) {
                    const auto i = base + node;
                    node = x[r * features + feature[i]] <= threshold[i] ? left[i] : right[i];
                }
                total += value[base + node];
            }
            output[c * rows + r] = total;
        }
    }
}
