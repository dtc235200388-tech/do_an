# Build stage
FROM mcr.microsoft.com/dotnet/sdk:9.0 AS build
WORKDIR /src

COPY TourBooking.Api/TourBooking.Api.csproj TourBooking.Api/
RUN dotnet restore TourBooking.Api/TourBooking.Api.csproj

COPY TourBooking.Api/ TourBooking.Api/
RUN dotnet publish TourBooking.Api/TourBooking.Api.csproj -c Release -o /app/publish /p:UseAppHost=false

# Runtime stage
FROM mcr.microsoft.com/dotnet/aspnet:9.0 AS runtime
WORKDIR /app

COPY --from=build /app/publish .
RUN mkdir -p /app/uploads/images /app/uploads/itineraries /app/logs/emails

ENV ASPNETCORE_ENVIRONMENT=Production
ENV PORT=10000
EXPOSE 10000

ENTRYPOINT ["sh", "-c", "exec dotnet TourBooking.Api.dll --urls http://0.0.0.0:${PORT:-10000}"]
