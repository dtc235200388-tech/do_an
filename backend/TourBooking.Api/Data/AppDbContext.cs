using Microsoft.EntityFrameworkCore;
using TourBooking.Api.Models;

namespace TourBooking.Api.Data;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

    public DbSet<User> Users => Set<User>();
    public DbSet<Destination> Destinations => Set<Destination>();
    public DbSet<Tour> Tours => Set<Tour>();
    public DbSet<TourImage> TourImages => Set<TourImage>();
    public DbSet<TourItinerary> TourItineraries => Set<TourItinerary>();
    public DbSet<Departure> Departures => Set<Departure>();
    public DbSet<Promotion> Promotions => Set<Promotion>();
    public DbSet<Booking> Bookings => Set<Booking>();
    public DbSet<Payment> Payments => Set<Payment>();
    public DbSet<Review> Reviews => Set<Review>();
    public DbSet<ChatSession> ChatSessions => Set<ChatSession>();
    public DbSet<ChatMessage> ChatMessages => Set<ChatMessage>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<User>()
            .HasIndex(u => u.Email)
            .IsUnique();

        modelBuilder.Entity<Destination>()
            .HasIndex(d => d.Slug)
            .IsUnique();

        modelBuilder.Entity<Tour>()
            .HasIndex(t => t.Code)
            .IsUnique();

        modelBuilder.Entity<Tour>()
            .HasIndex(t => t.Slug)
            .IsUnique();

        modelBuilder.Entity<Departure>()
            .HasIndex(d => new { d.TourId, d.DepartureDate });

        modelBuilder.Entity<Promotion>()
            .HasIndex(p => p.Code)
            .IsUnique();

        modelBuilder.Entity<Booking>()
            .HasIndex(b => b.BookingCode)
            .IsUnique();

        modelBuilder.Entity<Booking>()
            .HasIndex(b => new { b.BookingStatus, b.ExpiresAt });

        modelBuilder.Entity<Payment>()
            .HasIndex(p => p.VnpTxnRef)
            .IsUnique();

        modelBuilder.Entity<TourImage>()
            .HasOne(i => i.Tour)
            .WithMany(t => t.Images)
            .HasForeignKey(i => i.TourId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<TourItinerary>()
            .HasOne(i => i.Tour)
            .WithMany(t => t.Itineraries)
            .HasForeignKey(i => i.TourId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<Departure>()
            .HasOne(d => d.Tour)
            .WithMany(t => t.Departures)
            .HasForeignKey(d => d.TourId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<Payment>()
            .HasOne(p => p.Booking)
            .WithMany(b => b.Payments)
            .HasForeignKey(p => p.BookingId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<ChatMessage>()
            .HasOne(m => m.Session)
            .WithMany(s => s.Messages)
            .HasForeignKey(m => m.SessionId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
