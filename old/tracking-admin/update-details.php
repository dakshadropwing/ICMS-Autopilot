<?php require_once "includes/header.php"; ?>  
<script type="text/javascript" src="https://ajax.googleapis.com/ajax/libs/jquery/1.11.1/jquery.min.js"></script>
    <script type="text/javascript" src="time-picker/jquery.timepicker.js"></script>
  <link rel="stylesheet" type="text/css" href="time-picker/jquery.timepicker.css" />

  <script type="text/javascript" src="time-picker/lib/bootstrap-datepicker.js"></script>


  <script type="text/javascript" src="time-picker/lib/site.js"></script>
  
		<script type="text/javascript">
	 var k = jQuery.noConflict(true);
		</script>
<div class="main">

    <div class="container">


      <div class="row">
      	
      	<div class="col-md-12">
      		
      		<div class="widget stacked">
<?php if($_GET['msg'] == 'update') { ?>
				 <div class="alert alert-success">
				  <button type="button" class="close" data-dismiss="alert">&times;</button>
				    Updated Successfully..!
				</div>
				<?php } ?>	
      			<div class="widget-header">
					
					<h3>Update Site Details</h3>
				</div> <!-- /widget-header -->
				
				<div class="widget-content">



					
					<form method="post" id="form" class="form-horizontal col-md-7" enctype="multipart/form-data">
								<?php 
								$sql = $con->query("select * from `settings` where `entry_id` = 1");
  $res = $sql->fetch(PDO::FETCH_OBJ);
								?>

						
						<fieldset>
						    <div class="form-group">
						      <label for="name" class="col-lg-4">Site Title</label>

								<div class="col-lg-8">
						 <input type="text" name="title" id="title" class="form-control" value="<?php echo $res->title; ?>"  >
								</div>
						    </div>

						    <div class="form-group">
						      <label for="name" class="col-lg-4">Meta Title</label>

								<div class="col-lg-8">
						 <input type="text" name="meta_title" id="meta_title" class="form-control" value="<?php echo $res->meta_title; ?>"  >
								</div>
						    </div>

						    <div class="form-group">
						      <label for="name" class="col-lg-4">Meta Description</label>

								<div class="col-lg-8">
						 <textarea name="description" class="form-control" rows="4"><?php echo $res->description; ?></textarea>
								</div>
						    </div>

						    <div class="form-group">
						      <label for="name" class="col-lg-4">Meta Keywords</label>

								<div class="col-lg-8">
						 <textarea name="keywords" class="form-control" rows="4"><?php echo $res->keywords; ?></textarea>
								</div>
						    </div>

						     <div class="form-group">
						      <label for="message" class="col-lg-4"> Email</label>
						      <div class="col-lg-8">
						         <input type="text" name="email" id="email" class="form-control" value="<?php echo $res->email; ?>"  s>
						        </div>
						    </div>
                            
                            <div class="form-group">
						      <label for="message" class="col-lg-4">From Email</label>
						      <div class="col-lg-8">
						         <input type="text" name="femail" id="femail" class="form-control" value="<?php echo $res->femail; ?>"  s>
						        </div>
						    </div>
                            
                             <div class="form-group">
						      <label for="message" class="col-lg-4">Forgot Password Email</label>
						      <div class="col-lg-8">
						        <input type="text" name="fpemail" id="fpemail" class="form-control" value="<?php echo $res->fpemail; ?>"  >
						        </div>
						    </div>
                            
                            <div class="form-group">
						      <label for="message" class="col-lg-4">SMS Mobile no</label>
						      <div class="col-lg-8">
						        <input type="text" name="phone" id="phone" class="form-control" value="<?php echo $res->phone; ?>"  >
						        </div>
						    </div>

						     <div class="form-group">
						      <label for="message" class="col-lg-4">Min Time To Delivery [In Minutes]</label>
						      <div class="col-lg-8">
						        <input type="text" name="min_time" id="min_time" class="form-control" value="<?php echo $res->min_time; ?>"  >
						        </div>
						    </div>

						    <div class="form-group">
						      <label for="name" class="col-lg-4">Address</label>

								<div class="col-lg-8">
						 <textarea name="address" class="form-control" rows="4"><?php echo $res->address; ?></textarea>
								</div>
						    </div>
						    <div class="form-group">
						      <label for="message" class="col-lg-4">Call Us No</label>
						      <div class="col-lg-8">
						        <input type="text" name="call_us" id="call_us" class="form-control" value="<?php echo $res->call_us; ?>"  >
						        </div>
						    </div>
						    <!-- <div class="form-group">
						      <label for="message" class="col-lg-4">Delivery Charge</label>
						      <div class="col-lg-8">
						        <input type="text" name="delivery_charge" id="delivery_charge" class="form-control" value="<?php echo $res->delivery_charge; ?>"  >
						        </div>
						    </div>
						    <div class="form-group">
						      <label for="message" class="col-lg-4">Min Order Amount</label>
						      <div class="col-lg-8">
						        <input type="text" name="min_order_amount" id="min_order_amount" class="form-control" value="<?php echo $res->min_order_amount; ?>"  >
						        </div>
						    </div> -->
						    <!-- <div class="form-group">											
											<label for="name" class="col-lg-4">Opening Timings :</label>
											<div class="col-lg-8">
              <input id="timeformatExample1" type="text" class="time" style="width:70px;" name="from_time" value="<?php echo $res->from_time; ?>" /> To <input id="timeformatExample2" type="text" class="time" style="width:70px;" name="to_time" value="<?php echo $res->to_time; ?>"  />                           
																																								
            <script>
                k(function() {
                    k('#timeformatExample1').timepicker({ 'timeFormat': 'h:i A' });
                    k('#timeformatExample2').timepicker({ 'timeFormat': 'h:i A' });
                });
            </script>
										  </div>
												</div> -->
						   <!-- <div class="form-group">
						      <label for="message" class="col-lg-4">Mandrilapp API</label>
						      <div class="col-lg-8">
						        <input type="text" name="mandrillapp" id="mandrillapp" class="form-control" value="<?php echo $res->mandrillapp; ?>"  >
						        </div>
						    </div> -->
                            
                            <div class="form-group">
						      <label for="message" class="col-lg-4">Previous Site Logo</label>
						      <div class="col-lg-8">
						        <?php if($res->logo == '') { echo "Not Yet Updated"; } else { ?>
										  <img src="img/<?php echo $res->logo; ?>" width="150" style="background: #157ed2;" />
										  <?php } ?>
						        </div>
						    </div>
                            
                            <div class="form-group">
						      <label for="message" class="col-lg-4">Site Logo</label>
						      <div class="col-lg-8">
						        <input type="file" name="logo" id="logo" class="form-control" />
						        </div>
						    </div>
                            
                            <div class="form-group">
						      <label for="message" class="col-lg-4">Previous Fav Icon</label>
						      <div class="col-lg-8">
						         <?php if($res->fav_icon == '') { echo "Not Yet Updated"; } else { ?>
										  <img src="../<?php echo $res->fav_icon; ?>" width="25" />
										  <?php } ?>
						        </div>
						    </div>
						    
				           <div class="form-group">
						      <label for="message" class="col-lg-4">Fav Icon</label>
						      <div class="col-lg-8">
						        <input type="file" name="fav_icon" id="fav_icon" class="form-control" />
						        </div>
						    </div>

				          
                            
							<br />
				          
						    <div class="form-group">
						    	<div class="col-lg-4"></div>

						    	<div class="col-lg-8">
						      <button type="submit" class="btn btn-success"> Update</button>
						  </div>
						    </div>
						  </fieldset>
						</form>
					
				</div> <!-- /widget-content -->
					
			</div> <!-- /widget -->					
			
	    </div> <!-- /col-md-12 -->     	
      	
      	
      </div> <!-- /row -->




    </div> <!-- /container -->
    
</div> <!-- /main -->
    

<?php require_once "includes/footer.php"; ?>

<?php
if(isset($_POST['title']))
{
foreach ($_POST AS $key => $value) {
 $_POST[$key] = addslashes($value);
}
extract($_POST); 

/*$date = date("d-m-Y");
$date_time = strtotime($date);
$from_time_str = strtotime($from_time)-$date_time;
$to_time_str = strtotime($to_time)-$date_time;*/


		 $sqld = $con->query("select * from `settings` where `entry_id` = 1");
  $resd = $sqld->fetch(PDO::FETCH_OBJ); 
		 
	 if ($_FILES['logo']['name'] != '') { 
			$oname=$_FILES["logo"]["name"];
			$pos = strrpos($oname, ".");
			$extension=substr($oname,$pos+1);
			$extension=strtolower($extension);
			if($extension == 'jpg' || $extension == 'jpeg' || $extension == 'gif' || $extension == 'png') {
			$tn = $_FILES["logo"]["tmp_name"];
			$path = "img/logo.".$extension;
			 move_uploaded_file($tn,$path);
			 $logo = 'logo.'.$extension;
			 } else {
			 $logo = $resd->logo;
			 }
			 } else {
			 $logo = $resd->logo;
			 }
			 
			 if ($_FILES['fav_icon']['name'] != '') { 
			$oname=$_FILES["fav_icon"]["name"];

			$tn = $_FILES["fav_icon"]["tmp_name"];
			$path = "../".$oname;
			 move_uploaded_file($tn,$path);
			 $fav_icon = $oname;
			
			 } else {
			 $fav_icon = $resd->fav_icon;
			 }

$result = $con->query("UPDATE  `settings` SET  `title` =  '$title',
		`keywords` =  '$keywords',
		`description` =  '$description',
		`url` =  '$url',
		`email` =  '$email',
		`femail` =  '$femail',
		`meta_title` = '$meta_title',
		/*`mandrillapp` = '$mandrillapp',*/
		`phone` =  '$phone',
		`fpemail` = '$fpemail',
		`delivery_charge` = '$delivery_charge',
		`meta_title` = '$meta_title',
		`description` = '$description',
		`keywords` = '$keywords',
		`min_order_amount` = '$min_order_amount',
		`call_us` = '$call_us',
		`from_time` = '$from_time',
		`from_time_str` = '$from_time_str',
		`to_time` = '$to_time',
		`to_time_str` = '$to_time_str',
		`address` = '$address',
		`min_time` = '$min_time',
		`logo` =  '$logo',
		`fav_icon` =  '$fav_icon' WHERE  `entry_id` =1");

if($result)
{
 echo "<script>document.location.href='update-details.php?msg=update'</script>";
} 

}
?>

<!-- validation init -->
		<script type="text/javascript">
			$(function()
			{
						
				$("#form").validate(
				{
					// Rules for form validation
					rules:
					{
						title:
						{
							required: true
						},
						email:
						{
							required: true,
							email: true
						},
						femail:
						{
							required: true,
							email: true
						},
						url:
						{
							required: true,
							url: true
						},
						keywords:
						{
							required: true
						},
						description:
						{
							required: true
						},
						mandrillapp:
						{
							required: true
						},
						fpemail:
						{
							required: true,
							email: true
						},
						min_time:
						{
							required: true,
							digits: true
						}
						
					},
					
					// Messages for form validation
					messages:
					{
						
						title:
						{
							required: 'Please enter site title',
						},
						email:
						{
							required: 'Please enter email',
						},
						femail:
						{
							required: 'Please enter from email',
						},
						url:
						{
							required: 'Please enter site url',
						},
						keywords:
						{
							required: 'Please enter meta keywords',
						},
						description:
						{
							required: 'Please enter meta description',
						}
					},					
					
					// Do not change code below
					errorPlacement: function(error, element)
					{
						error.appendTo(element.parent());
					}
				});
			});			
		</script>
		<!--/ validation init -->