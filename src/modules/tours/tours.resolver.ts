import { Resolver, Query, Mutation, Args, Int, Context } from "@nestjs/graphql";
import { UseGuards } from "@nestjs/common";
import { ToursService } from "./tours.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";
import { TourPackageType } from "./dto/tour-package.type";
import { TourCategoryType } from "./dto/tour-category.type";
import { TourBookingType } from "./dto/tour-booking.type";
import { SearchToursInput } from "./dto/search-tours.input";
import { CreateTourPackageInput } from "./dto/create-tour-package.input";
import { UpdateTourPackageInput } from "./dto/update-tour-package.input";
import { CreateTourBookingInput } from "./dto/create-tour-booking.input";
import { CreateBookingData } from "./dto/create-tour-booking.dto";
import { CreateTourCategoryInput } from "./dto/create-tour-category.input";
import { TourStatsType } from "./dto/tour-stats.type";

@Resolver()
export class ToursResolver {
  constructor(private readonly toursService: ToursService) {}

  // ========== PUBLIC QUERIES ==========

  @Query(() => [TourPackageType])
  async tourPackages(
    @Args("filters", { nullable: true }) filters?: SearchToursInput,
  ) {
    return this.toursService.findAllTourPackages(filters || {});
  }

  @Query(() => TourPackageType)
  async tourPackage(
    @Args("id", { type: () => Int, nullable: true }) id?: number,
    @Args("slug", { nullable: true }) slug?: string,
  ) {
    if (id) {
      return this.toursService.findTourPackageById(id, true);
    } else if (slug) {
      return this.toursService.findTourPackageBySlug(slug);
    }
    throw new Error("Either id or slug must be provided");
  }

  @Query(() => [TourCategoryType])
  async tourCategories(
    @Args("active", { nullable: true, defaultValue: true }) active: boolean,
  ) {
    return this.toursService.findAllCategories(active);
  }

  @Query(() => [TourPackageType])
  async featuredTours(
    @Args("limit", { type: () => Int, nullable: true }) limit?: number,
  ) {
    return this.toursService.getFeaturedTours(limit || 6);
  }

  // ========== PROTECTED QUERIES ==========

  @Query(() => [TourBookingType])
  @UseGuards(JwtAuthGuard)
  async myTourBookings(
    @Context() context: any,
    @Args("status", { nullable: true }) status?: string,
  ) {
    const userId = context.req.user.id;
    return this.toursService.getUserBookings(userId, { status });
  }

  // ========== ADMIN QUERIES ==========

@Query(() => TourStatsType)
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("admin")
async tourStats(): Promise<TourStatsType> {
  return this.toursService.getTourStats();
}


  // ========== ADMIN MUTATIONS ==========

  @Mutation(() => TourPackageType)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async createTourPackage(@Args("data") data: CreateTourPackageInput) {
    return this.toursService.createTourPackage(data);
  }

  @Mutation(() => TourPackageType)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async updateTourPackage(
    @Args("id", { type: () => Int }) id: number,
    @Args("data") data: UpdateTourPackageInput,
  ) {
    return this.toursService.updateTourPackage(id, data);
  }

  @Mutation(() => TourPackageType)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async toggleTourPackageActive(@Args("id", { type: () => Int }) id: number) {
    return this.toursService.togglePackageActive(id);
  }

  @Mutation(() => TourPackageType)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async toggleTourPackageFeatured(@Args("id", { type: () => Int }) id: number) {
    return this.toursService.togglePackageFeatured(id);
  }

  @Mutation(() => TourCategoryType)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async createTourCategory(@Args("data") data: CreateTourCategoryInput) {
    return this.toursService.createCategory(data);
  }
  // ========== USER MUTATIONS ==========

  @Mutation(() => TourBookingType)
  @UseGuards(JwtAuthGuard)
  async createTourBooking(
    @Args("data") data: CreateTourBookingInput,
    @Context() context: any,
  ) {
    // Create the data object for the service
    const bookingData: CreateBookingData = {
      user_id: context.req.user.id,
      tour_package_id: data.tour_package_id,
      departure_id: data.departure_id,
      total_participants: data.total_participants,
      participants_details: data.participants_details,
      special_requirements: data.special_requirements,
      payment_method: data.payment_method,
    };

    return this.toursService.createBooking(bookingData);
  }
}
