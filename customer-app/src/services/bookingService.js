import api from "./api";

export const bookingService = {
  async createBooking(booking) {
    const { data } = await api.post("/bookings", booking);
    return {
      ...data.data.booking,
      alternativeAssigned: data.data.alternativeAssigned,
      serverMessage: data.data.message
    };
  },
  async getMyBookings(params = {}) {
    const { data } = await api.get("/bookings/my", { params });
    return data.data;
  },
  async getBooking(id) {
    const { data } = await api.get(`/bookings/${encodeURIComponent(id)}`);
    return data.data.booking;
  },
  async cancelBooking(id, reason) {
    const { data } = await api.patch(`/bookings/${encodeURIComponent(id)}/cancel`, { reason });
    return data.data.booking;
  },
  async approveTripAdjustments(id, decisions) {
    const { data } = await api.post(`/bookings/${encodeURIComponent(id)}/adjustments/approve`, decisions);
    return data.data.booking;
  },
  async generateStartOtp(id) {
    const { data } = await api.post(`/bookings/${encodeURIComponent(id)}/start-otp/generate`);
    return data.data;
  }
};
export default bookingService;
