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
  UseInterceptors,
  UsePipes,
  ValidationPipe,
  UploadedFile,
  UploadedFiles,
  HttpStatus,
  HttpCode,
} from "@nestjs/common";
import { ToursService } from "./tours.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";
import { CreateTourPackageDto } from "./dto/create-tour-package.dto";
import { UpdateTourPackageDto } from "./dto/update-tour-package.dto";
import { SearchToursDto } from "./dto/search-tours.dto";
import { CreateTourCategoryDto } from "./dto/create-tour-category.dto";
import {
  CreateTourBookingDto,
  CreateBookingData,
} from "./dto/create-tour-booking.dto";
import { CreateTourDestinationDto } from "./dto/create-tour-destination.dto";
import { CreateTourDepartureDto } from "./dto/create-tour-departure.dto";
import { UpdateTourDepartureDto } from "./dto/update-tour-departure.dto";
import { CreateItineraryDayDto } from "./dto/create-itinerary-day.dto";
import { UpdateItineraryDayDto } from "./dto/update-itinerary-day.dto";
import { UploadService } from "modules/upload/upload.service";
import { FileUploadInterceptor } from "common/file-upload.interceptor";
import { FilesInterceptor } from "@nestjs/platform-express/multer/interceptors/files.interceptor";
import * as path from "path";
import { FileInterceptor } from "@nestjs/platform-express/multer/interceptors/file.interceptor";
import { UpdateTourCategoryDto } from "./dto/update-tour-category.dto";
import { TourDestinationImageUploadDto } from "./dto/tour-destination-image-upload.dto";
import { UpdateTourDestinationDto } from "./dto/update-tour-destination.dto";
import { FileFieldsInterceptor } from "@nestjs/platform-express";

@Controller("tours")
export class ToursController {
  constructor(
    private readonly toursService: ToursService,
    private readonly uploadService: UploadService,
  ) {}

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

  @Get("destinations")
  async findAllDestinations(
    @Query("popular") popular: string,
    @Query("state") state: string,
    @Query("is_active") is_active: string,
  ) {
    return this.toursService.findAllDestinations({
      is_popular: popular === "true" ? true : undefined,
      state: state || undefined,
      is_active:
        is_active === "true" ? true : is_active === "false" ? false : undefined,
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
    @Query("is_active") isActive: string,
  ) {
    return this.toursService.getDepartures(tourId, {
      from_date: fromDate ? new Date(fromDate) : undefined,
      to_date: toDate ? new Date(toDate) : undefined,
      available_only: availableOnly === "true",
      is_active:
        isActive === "true" ? true : isActive === "false" ? false : undefined,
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
  @UseInterceptors(FileInterceptor("image"))
  async createCategory(
    @Body() categoryDto: CreateTourCategoryDto,
    @UploadedFile() image?: Express.Multer.File,
  ) {
    // Process image if provided
    let imageUrl: string | undefined;
    if (image) {
      // Optimize and save image
      const imagePath =
        await this.toursService.handleCategoryImageUpload(image);
      // Generate URL (adjust based on your storage setup)
      imageUrl = `/uploads/tour/categories/${path.basename(imagePath)}`;
    }

    return this.toursService.createCategory({
      ...categoryDto,
      image_url: imageUrl,
    });
  }

  @Put("categories/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  @UseInterceptors(FileInterceptor("image"))
  async updateCategory(
    @Param("id", ParseIntPipe) id: number,
    @Body() updateData: UpdateTourCategoryDto,
    @UploadedFile() image?: Express.Multer.File,
  ) {
    // Process image if provided
    if (image) {
      // Delete old image if exists
      const existingCategory = await this.toursService.findCategoryById(id);
      if (existingCategory.image_url) {
        await this.toursService.deleteCategoryImage(existingCategory.image_url);
      }

      // Optimize and save new image
      const imagePath =
        await this.toursService.handleCategoryImageUpload(image);
      // Generate URL
      const imageUrl = `/uploads/tour/categories/${path.basename(imagePath)}`;
      updateData["image_url"] = imageUrl;
    }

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

    // Delete image if exists
    if (category.image_url) {
      await this.toursService.deleteCategoryImage(category.image_url);
    }

    await this.toursService["db"].query(
      "DELETE FROM tour_categories WHERE id = $1",
      [id],
    );

    await this.toursService["cache"].delPattern("tour_categories:*");
    return { message: "Category deleted successfully" };
  }

  @Get("categories")
  async findAllCategories(@Query("active") active: string) {
    const activeOnly = active === "true" || active === undefined;
    return this.toursService.findAllCategories(activeOnly);
  }

  // Tour Destinations
  @Post("destinations")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: "image", maxCount: 1 },
        { name: "gallery_files", maxCount: 10 },
      ],
      {
        limits: { fileSize: 5 * 1024 * 1024 },
        fileFilter: (req, file, cb) => {
          if (file.mimetype.startsWith("image/")) {
            cb(null, true);
          } else {
            cb(new Error("Only image files are allowed"), false);
          }
        },
      },
    ),
  )
  async createDestinationWithImage(
    @Body() destinationDto: CreateTourDestinationDto,
    @UploadedFiles()
    files?: {
      image?: Express.Multer.File[];
      gallery_files?: Express.Multer.File[];
    },
  ) {
    let imageUrl: string | undefined;

    // Process main image
    if (files?.image && files.image.length > 0) {
      imageUrl = await this.toursService.handleDestinationImageUpload(
        files.image[0],
      );
    }

    // Process gallery images
    const galleryUrls: string[] = [];
    if (files?.gallery_files && files.gallery_files.length > 0) {
      for (const file of files.gallery_files) {
        const galleryUrl =
          await this.toursService.handleDestinationImageUpload(file);
        galleryUrls.push(galleryUrl);
      }
    }

    // Combine existing gallery URLs with new ones
    const finalGallery = [...(destinationDto.gallery || []), ...galleryUrls];

    return this.toursService.createDestination({
      ...destinationDto,
      image_url: imageUrl,
      gallery: finalGallery,
    });
  }

  @Put("destinations/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: "image", maxCount: 1 },
        { name: "gallery_files", maxCount: 10 },
      ],
      {
        limits: { fileSize: 5 * 1024 * 1024 },
        fileFilter: (req, file, cb) => {
          if (file.mimetype.startsWith("image/")) {
            cb(null, true);
          } else {
            cb(new Error("Only image files are allowed"), false);
          }
        },
      },
    ),
  )
  async updateDestinationWithImage(
    @Param("id", ParseIntPipe) id: number,
    @Body() updateData: UpdateTourDestinationDto & { removedImages?: string[] }, // Add removedImages
    @UploadedFiles()
    files?: {
      image?: Express.Multer.File[];
      gallery_files?: Express.Multer.File[];
    },
  ) {
    const existingDestination = await this.toursService.findDestinationById(id);
    const updatePayload: any = { ...updateData };

    // Process main image
    if (files?.image && files.image.length > 0) {
      const imageUrl = await this.toursService.handleDestinationImageUpload(
        files.image[0],
      );
      updatePayload.image_url = imageUrl;
    }

    // Process removed images
    if (updateData.removedImages && Array.isArray(updateData.removedImages)) {
      for (const imageUrl of updateData.removedImages) {
        await this.toursService.deleteDestinationImage(imageUrl);
      }
    }

    // Process gallery images
    let galleryUrls: string[] = [];

    // Start with existing gallery (filter out removed images)
    if (
      existingDestination.gallery &&
      Array.isArray(existingDestination.gallery)
    ) {
      galleryUrls = existingDestination.gallery.filter(
        (url) => !updateData.removedImages?.includes(url),
      );
    }

    // Add any gallery URLs from the update data
    if (updateData.gallery && Array.isArray(updateData.gallery)) {
      galleryUrls = [...galleryUrls, ...updateData.gallery];
    }

    // Add new gallery files
    if (files?.gallery_files && files.gallery_files.length > 0) {
      for (const file of files.gallery_files) {
        const galleryUrl =
          await this.toursService.handleDestinationImageUpload(file);
        galleryUrls.push(galleryUrl);
      }
    }

    // Remove duplicates
    galleryUrls = [...new Set(galleryUrls)];
    updatePayload.gallery = galleryUrls;

    // Remove temporary fields
    delete updatePayload.removedImages;
    delete updatePayload.image;
    delete updatePayload.gallery_files;

    return this.toursService.updateDestination(id, updatePayload);
  }
  @Get("destinations/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async findDestinationById(@Param("id", ParseIntPipe) id: number) {
    return this.toursService.findDestinationById(id);
  }

  @Put("destinations/:id/toggle-active")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async toggleDestinationActive(@Param("id", ParseIntPipe) id: number) {
    return this.toursService.toggleDestinationActive(id);
  }

  @Delete("destinations/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async deleteDestination(@Param("id", ParseIntPipe) id: number) {
    return this.toursService.deleteDestination(id);
  }

  // Tour Departures
  @Post("departures")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async createDeparture(@Body() departureDto: CreateTourDepartureDto) {
    return this.toursService.createDeparture(departureDto);
  }

  @Get("departures/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async findDepartureById(@Param("id", ParseIntPipe) id: number) {
    return this.toursService.findDepartureById(id);
  }

  @Put("departures/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async updateDeparture(
    @Param("id", ParseIntPipe) id: number,
    @Body() updateDto: UpdateTourDepartureDto,
  ) {
    return this.toursService.updateDeparture(id, updateDto);
  }

  @Put("departures/:id/toggle-active")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async toggleDepartureActive(@Param("id", ParseIntPipe) id: number) {
    return this.toursService.toggleDepartureActive(id);
  }

  @Delete("departures/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async deleteDeparture(@Param("id", ParseIntPipe) id: number) {
    return this.toursService.deleteDeparture(id);
  }

  // Itinerary Days
  @Get("packages/:tourId/itinerary")
  async getTourItinerary(@Param("tourId", ParseIntPipe) tourId: number) {
    return this.toursService.getTourItinerary(tourId);
  }

  @Post("itinerary")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async createItineraryDay(@Body() dto: CreateItineraryDayDto) {
    return this.toursService.createItineraryDay(dto);
  }

  @Put("itinerary/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async updateItineraryDay(
    @Param("id", ParseIntPipe) id: number,
    @Body() updateDto: UpdateItineraryDayDto,
  ) {
    return this.toursService.updateItineraryDay(id, updateDto);
  }

  @Delete("itinerary/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async deleteItineraryDay(@Param("id", ParseIntPipe) id: number) {
    return this.toursService.deleteItineraryDay(id);
  }

  // Bookings (Admin)
  @Get("bookings")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async getAllBookings(
    @Query("status") status: string,
    @Query("from_date") fromDate: string,
    @Query("to_date") toDate: string,
    @Query("search") search: string,
    @Query("limit") limit: string,
    @Query("offset") offset: string,
  ) {
    return this.toursService.getAllBookings({
      status,
      from_date: fromDate ? new Date(fromDate) : undefined,
      to_date: toDate ? new Date(toDate) : undefined,
      search,
      limit: limit ? parseInt(limit) : undefined,
      offset: offset ? parseInt(offset) : undefined,
    });
  }

  @Get("bookings/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async getBookingById(@Param("id", ParseIntPipe) id: number) {
    return this.toursService.getBookingById(id);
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

  // new - endpoint to get overall stats

  @Post()
  @UseInterceptors(FileUploadInterceptor("main_image", "tours"))
  @UsePipes(new ValidationPipe({ transform: true }))
  async create(
    @Body() createTourPackageDto: CreateTourPackageDto,
    @UploadedFile() mainImageFile?: Express.Multer.File,
  ) {
    return this.toursService.create(createTourPackageDto, mainImageFile);
  }

  @Get()
  @UsePipes(new ValidationPipe({ transform: true }))
  async findAll(@Query() searchDto: SearchToursDto) {
    return this.toursService.findAll(searchDto);
  }

  @Get("stats")
  async getStats() {
    return this.toursService.getStats();
  }

  @Get(":id")
  async findOne(@Param("id", ParseIntPipe) id: number) {
    return this.toursService.findOne(id);
  }

  @Get("slug/:slug")
  async findBySlug(@Param("slug") slug: string) {
    return this.toursService.findBySlug(slug);
  }

  @Put(":id")
  @UseInterceptors(FileUploadInterceptor("main_image", "tours"))
  @UsePipes(new ValidationPipe({ transform: true }))
  async update(
    @Param("id", ParseIntPipe) id: number,
    @Body() updateTourPackageDto: UpdateTourPackageDto,
    @UploadedFile() mainImageFile?: Express.Multer.File,
  ) {
    return this.toursService.update(id, updateTourPackageDto, mainImageFile);
  }

  @Post(":id/gallery")
  @UseInterceptors(FilesInterceptor("images", 10))
  async updateGallery(
    @Param("id", ParseIntPipe) id: number,
    @UploadedFiles() galleryImages: Express.Multer.File[],
  ) {
    return this.toursService.updateGallery(id, galleryImages);
  }

  @Delete(":id/gallery/:index")
  @HttpCode(HttpStatus.OK)
  async removeGalleryImage(
    @Param("id", ParseIntPipe) id: number,
    @Param("index", ParseIntPipe) imageIndex: number,
  ) {
    return this.toursService.removeGalleryImage(id, imageIndex);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.OK)
  async remove(@Param("id", ParseIntPipe) id: number) {
    return this.toursService.remove(id);
  }
}
