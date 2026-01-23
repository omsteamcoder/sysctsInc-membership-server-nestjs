import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  ParseIntPipe,
  Req,
  BadRequestException,
} from "@nestjs/common";
import { ToursService } from "./tours.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";
import { CreateTourPackageDto } from "./dto/create-tour-package.dto";
import { UpdateTourPackageDto } from "./dto/update-tour-package.dto";
import { SearchToursDto } from "./dto/search-tours.dto";
import { CreateTourCategoryDto } from "./dto/create-tour-category.dto";
import { CreateTourBookingDto ,CreateBookingData} from "./dto/create-tour-booking.dto";

@Controller("tours")
export class ToursController {
  constructor(private readonly toursService: ToursService) {}

  // ========== PUBLIC ENDPOINTS ==========

  @Get("packages")
  async findAllTourPackages(@Query() searchDto: SearchToursDto) {
    // Force is_active = true for public endpoints
    if (searchDto.is_active === undefined) {
      searchDto.is_active = true;
    }
    return this.toursService.findAllTourPackages(searchDto);
  }

  @Get("packages/featured")
  async getFeaturedTours(@Query("limit") limit: string) {
    return this.toursService.getFeaturedTours(limit ? parseInt(limit) : 6);
  }

  @Get("packages/:id")
  async findTourPackageById(@Param("id", ParseIntPipe) id: number) {
    return this.toursService.findTourPackageById(id, true);
  }

  @Get("packages/slug/:slug")
  async findTourPackageBySlug(@Param("slug") slug: string) {
    return this.toursService.findTourPackageBySlug(slug);
  }

  @Get("categories")
  async findAllCategories(@Query("active") active: string) {
    const activeOnly = active === "true" || active === undefined;
    return this.toursService.findAllCategories(activeOnly);
  }

  @Get("destinations")
  async findAllDestinations(
    @Query("popular") popular: string,
    @Query("state") state: string,
  ) {
    return this.toursService.findAllDestinations({
      is_popular: popular === "true" ? true : undefined,
      state: state || undefined,
    });
  }

  @Get("destinations/popular")
  async getPopularDestinations(@Query("limit") limit: string) {
    return this.toursService.getPopularDestinations(
      limit ? parseInt(limit) : 8,
    );
  }

  @Get("departures/:tourId")
  async getDepartures(
    @Param("tourId", ParseIntPipe) tourId: number,
    @Query("from_date") fromDate: string,
    @Query("to_date") toDate: string,
    @Query("available_only") availableOnly: string,
  ) {
    return this.toursService.getDepartures(tourId, {
      from_date: fromDate ? new Date(fromDate) : undefined,
      to_date: toDate ? new Date(toDate) : undefined,
      available_only: availableOnly === "true",
    });
  }

  // ========== PROTECTED ENDPOINTS (User Bookings) ==========

  @Post("bookings")
  @UseGuards(JwtAuthGuard)
  async createBooking(
    @Body() bookingDto: CreateTourBookingDto,
    @Req() req: any,
  ) {
    // Create the data object for the service
    const bookingData: CreateBookingData = {
      user_id: req.user.id,
      tour_package_id: bookingDto.tour_package_id,
      departure_id: bookingDto.departure_id,
      total_participants: bookingDto.total_participants,
      participants_details: bookingDto.participants_details,
      special_requirements: bookingDto.special_requirements,
      payment_method: bookingDto.payment_method,
    };

    return this.toursService.createBooking(bookingData);
  }
  @Get("my-bookings")
  @UseGuards(JwtAuthGuard)
  async getUserBookings(
    @Req() req: any,
    @Query("status") status: string,
    @Query("limit") limit: string,
    @Query("offset") offset: string,
  ) {
    return this.toursService.getUserBookings(req.user.id, {
      status,
      limit: limit ? parseInt(limit) : undefined,
      offset: offset ? parseInt(offset) : undefined,
    });
  }

  // ========== ADMIN ENDPOINTS ==========

  @Post("categories")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async createCategory(@Body() categoryDto: CreateTourCategoryDto) {
    return this.toursService.createCategory(categoryDto);
  }

  @Put("categories/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async updateCategory(
    @Param("id", ParseIntPipe) id: number,
    @Body() updateData: any,
  ) {
    return this.toursService.updateCategory(id, updateData);
  }

  @Delete("categories/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async deleteCategory(@Param("id", ParseIntPipe) id: number) {
    const category = await this.toursService.findCategoryById(id);

    // Check if category has tours
    const toursCheck = await this.toursService["db"].query(
      "SELECT COUNT(*) as count FROM tour_packages WHERE category_id = $1",
      [id],
    );

    if (parseInt(toursCheck.rows[0].count, 10) > 0) {
      throw new BadRequestException(
        "Cannot delete category with associated tours",
      );
    }

    await this.toursService["db"].query(
      "DELETE FROM tour_categories WHERE id = $1",
      [id],
    );

    await this.toursService["cache"].delPattern("tour_categories:*");
    return { message: "Category deleted successfully" };
  }

  @Post("packages")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async createTourPackage(@Body() createDto: CreateTourPackageDto) {
    return this.toursService.createTourPackage(createDto);
  }

  @Put("packages/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async updateTourPackage(
    @Param("id", ParseIntPipe) id: number,
    @Body() updateDto: UpdateTourPackageDto,
  ) {
    return this.toursService.updateTourPackage(id, updateDto);
  }

  @Delete("packages/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async deleteTourPackage(@Param("id", ParseIntPipe) id: number) {
    return this.toursService.deleteTourPackage(id);
  }

  @Put("packages/:id/toggle-active")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async togglePackageActive(@Param("id", ParseIntPipe) id: number) {
    return this.toursService.togglePackageActive(id);
  }

  @Put("packages/:id/toggle-featured")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async togglePackageFeatured(@Param("id", ParseIntPipe) id: number) {
    return this.toursService.togglePackageFeatured(id);
  }

  @Post("departures")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async createDeparture(@Body() departureData: any) {
    return this.toursService.createDeparture(departureData);
  }

  @Get("stats")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async getTourStats() {
    return this.toursService.getTourStats();
  }

  @Put("bookings/:id/status")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async updateBookingStatus(
    @Param("id", ParseIntPipe) id: number,
    @Body("status") status: string,
    @Body("notes") notes: string,
    @Req() req: any,
  ) {
    return this.toursService.updateBookingStatus(
      id,
      status,
      req.user.id,
      notes,
    );
  }
}
