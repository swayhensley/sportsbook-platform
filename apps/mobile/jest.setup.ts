// @testing-library/react-native v12.4+ auto-extends the jest matchers on import.
import "@testing-library/react-native";

// expo-secure-store and expo-router are mocked via the adjacent __mocks__/
// directory (auto-applied for node modules), so their factories are transformed
// as normal source — a jest.mock() inline factory here would be rewritten by the
// NativeWind babel transform and fail the "no out-of-scope variables" guard.
