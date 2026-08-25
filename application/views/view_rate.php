<!--Slider Start-->
<style>
.inp {
    border:none;
    border-bottom: 1px solid #454B1B;
    padding: 5px 10px;
    outline: none;
 }

[placeholder]:focus::-webkit-input-placeholder {
    transition: text-indent 0.4s 0.4s ease; 
    text-indent: -100%;
    opacity: 1;
 }
 
 	.form-label {
		font-weight: 500 !important;
		color: #000000 !important;
		font-family: 'Montserrat', sans-serif;
		font-size: 12px;
		text-align: left !important;
		margin-bottom: unset;
		position: absolute;
		top: -9px;
		z-index: 9;
		background: #fff;
		min-height: 6px !important;
		width: auto;
		left: 15px;
		padding: 0px 2px !important;
		white-space: nowrap;
		max-width: unset;
		text-transform: capitalize;
	 }
</style>
<div class=" p-3" style="background-image:url(<?php echo base_url(); ?>public/uploads/<?php echo $sliders[0]['photo']; ?>);" >

        <div class="row">
            <div class="col-md-12">
                <div class="card card-info ">
                    <div class="card-body">
                        <h4 class="text-success">Shipping Rates</h4>
                         <form action='/home/get_rate/' action='post'>
                        <div class="tab-content" id="pills-tabContent">
                            <div class="tab-pane fade show active" id="pills-home" role="tabpanel" aria-labelledby="pills-home-tab">
                                <div class="row">
                                   	<div class="col-md-6 mb-3">
    									<label class="form-label" for="form-sm-input">From </label>
    									 <select class='form-control form-control-sm ' name='from' id='from' required>
                                                    <option value="India">India</option>
                                                 
                                         </select>
    								</div>
                                    <div class="col-md-6 mb-3">
    									<label class="form-label " for="form-sm-input">To</label>
    									 <select class='form-control form-control-sm select2 ' name='toid' id='toid' required>
    									      <option value="<?php echo $_POST['toid']; ?>"> <?php echo $_POST['toid']; ?></option>
    									      <option value="Australia"> Australia</option>
                                                   <?php foreach ($country as $countrylist) {  ?>
                                                     <option value="<?php echo $countrylist['name']; ?>"> <?php echo $countrylist['name']; ?></option>
                                                     <?php } ?>
                                         </select>
    								</div>
                                </div>
                                <div class="row mb-3">
                                   	<div class="col-md-4 ">
										<label class="form-label" for="form-sm-input">Weight</label>
										<input class="form-control form-control-sm" type="number" step='0.01' id="weight" min="0.5" max="71"  name='weight' value="<?php echo $_POST['weight']; ?>" placeholder="Weight" required>
									</div>
                                   
    									<input type='hidden'  name='type' id='type' value='ND' >
                                    <div class="col-md-4 mb-3">
                                            <label class="form-label">Mobile Number</label>
                                            <div class="input-group">
                                                <select class="form-select" name="country_code" required>
                                                    <option value="+91" selected>+91</option>
                                                    <option value="+1">+1</option>
                                                    <option value="+44">+44</option>
                                                    <option value="+61">+61</option>
                                                    <option value="+971">+971</option>
                                                    <option value="+65">+65</option>
                                                    <?php
                                                    $countries = json_decode(file_get_contents("https://restcountries.com/v3.1/all?fields=idd,name"), true);
                                                    usort($countries, fn($a, $b) => strcmp($a['name']['common'], $b['name']['common']));
                                                    foreach ($countries as $country) {
                                                        $code = $country['idd']['root'] ?? '';
                                                        $suffix = $country['idd']['suffixes'][0] ?? '';
                                                        if ($code && $suffix) {
                                                            $full = $code . $suffix;
                                                            echo "<option value=\"$full\">$full </option>";
                                                        }
                                                    }
                                                    ?>
                                                </select>
                                                <input type="number" class="form-control" name="phone" placeholder="Mobile Number" minlength="6" maxlength="15" pattern="\d+" required>
                                            </div>
                                        </div>
                                        
                                        <div class="col-md-4 mb-3">
                                            <label class="form-label">Email (Optional)</label>
                                            <input type="email" class="form-control" name="email" placeholder="you@example.com">
                                        </div>
    							
    							</div>	
                                   <button type="submit" class="btn btn-success" id="submit_btn"> calculate</button>
                                   
                                 
                             </div>
                        </div>
                         </form>
                    </div>
                </div>
            </div>
        </div>
    </div>

<style>
table {
  border-collapse: collapse;
  width: 100%;
  border: 1px solid #ddd;
}

th, td {
  text-align: left;
  padding: 16px;
}
</style>  
 <h4 style=' margin: 30px; border: 1px solid #4CAF50;'><?php echo $_POST['from'].'-'.$_POST['toid'].'- Weight :'.$_POST['weight']; ?> KG</h4>
  <div class="row">
           <div class="table-responsive" style=' margin: 30px; border: 1px solid #4CAF50;'>   
          
			  <table class="table" id="my-table-id" border=1>
				<thead>
				  <tr>
					<th>#</th>
					<th>Name</th>
					<th>amount</th>
						<th>Days</th>
					<th>Book Now</th>
				 </tr>
				</thead>
				<tbody>
            <?php
            
            //	$url="http://uniexgo.com/mobile/rateselect.php?from=dddd&toid=". urlencode($_POST['toid'])."&weight=".$_POST['weight'];
                                         //       $result = file_get_contents($url);
                                         
                                         $cno = str_replace("+", " ", $_POST['toid']);
                                         $curl = curl_init();

curl_setopt_array($curl, array(
  //CURLOPT_URL => 'http://uniexgo.com/uniexgo/app/v1/api/get_rate',
  CURLOPT_URL => 'https://mycourierapp.com/api/rate/international',
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_ENCODING => '',
  CURLOPT_MAXREDIRS => 10,
  CURLOPT_TIMEOUT => 0,
  CURLOPT_FOLLOWLOCATION => true,
  CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_1_1,
  CURLOPT_CUSTOMREQUEST => 'POST',
 // CURLOPT_POSTFIELDS => array('from' => 'to','to' =>  urlencode($_GET['toid']),'type' => 'international','btype' => 'ND','weight' => $_POST['weight']),
  CURLOPT_POSTFIELDS => array('from' => 'to','country' => $cno,'type' => 'international','btype' => 'ND','totalweight' =>  $_POST['weight'] ),
   CURLOPT_HTTPHEADER => array(
    'X-API-KEY: 500b9bb570d4e2ab7e5e126e24941f05',
    'Authorization: Basic bXljb3VyaWVyYXBwOnVuaWV4QCE=',
    'Cookie: ci_session=9dbim8vkhrk4jon91vsimr6qgfpro53n'
  ),
));

$response = curl_exec($curl);

curl_close($curl);

                                                $vars = json_decode($response, true);
    
          
                     	$from = $this->input->post('from', TRUE);
        $toid = $this->input->post('toid', TRUE);
        $weight = $this->input->post('weight', TRUE);
        $type = $this->input->post('type', TRUE);
        $phone = $this->input->post('phone', TRUE);
         $country_code = $this->input->post('country_code', TRUE);
         $email = $this->input->post('email', TRUE);
          
             //$message = "Your Quoted Rate for $toid - $weight Kg\n";
      
            $item1="";$item2="";$item3="";$item4="";
			  for($i=0;$i<count($vars);$i++){
			      if($i < 4){
			         $showname= $vars[$i]['showname'];
			         $finalrate= $vars[$i]['finalrate'];
			         //  $message .= "$showname - Rs. $finalrate\n";
			         
			          $line = $vars[$i]['showname'] . " - Rs. " . $vars[$i]['finalrate'];
			          
			         if ($i == 0) $item1 = $line;
                    elseif ($i == 1) $item2 = $line;
                    elseif ($i == 2) $item3 = $line;
                    elseif ($i == 3) $item4 = $line;
      
                ?>
				 <tr>
        <td><?php echo $i+1; ?></td>
        <td><?php echo $vars[$i]['showname']; ?></td>
        <td><?php echo $vars[$i]['finalrate']; ?></td>
        <td><?php echo $vars[$i]['message']; ?></td>
                <td><button class='success' >Book Now</button></td>

     
     
      </tr>
                <!--<div class="offset-md-2 col-md-8 offset-md-2 offset-lg-0 col-lg-4 offset-lg-0 offset-lg-0">
                    <div class="price-item">
                        <div class="price-header">
                           
                            <p><?php echo $row['subtitle']; ?></p>
                        </div>
                        <div class="price-body">
                            <?php echo $row['text']; ?>
                        </div>
                        <div class="price-footer">
                            <div class="button-df">
                                <a href="<?php echo $row['button_url']; ?>"><?php echo $row['button_text']; ?> <i class="fa fa-chevron-circle-right"></i></a>
                            </div>
                        </div>
                    </div>
                </div>-->
                <?php
				//$i++;
			      }
            }
            
           //  $message .= "\nThanks for choosing Uniex Courier.\nYou can start by saying Hi to begin a new conversation.";
      

 


$fullmobile = str_replace('+', '', $country_code) . $phone;

if (strlen($fullmobile) > 8 && $weight > 0 && $weight < 100) {
        $payload = [
            "sendTo" => $fullmobile,
            "templetName" => "rate_send_new",
            "exampleArr" => [$toid,$weight,$item1, $item2,$item3,$item4],
            "token" => "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1aWQiOiJ6aWFUR1ZpM0F0Q2x0cm02YlN2ZFlsdWIxdGJtYTlEYyIsInJvbGUiOiJ1c2VyIiwiaWF0IjoxNzQ3Nzk2ODc3fQ.svuX_4OUAn2W3-jqVlbwmnjowzgf3XvGfJDF_EHTjGE"
        ];
        
        $curl = curl_init();
        
        curl_setopt_array($curl, array(
            CURLOPT_URL => 'https://whats.mycourierapp.com/api/v1/send_templet',
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_ENCODING => '',
            CURLOPT_MAXREDIRS => 10,
            CURLOPT_TIMEOUT => 10,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_1_1,
            CURLOPT_CUSTOMREQUEST => 'POST',
            CURLOPT_POSTFIELDS => json_encode($payload),
            CURLOPT_HTTPHEADER => array(
                'Content-Type: application/json',
                'Authorization: Bearer ' . $payload['token']
            ),
        ));
        
        $response = curl_exec($curl);
        
        
        
        curl_close($curl);
        
        //echo $response;
        
        
        
        // Compose WhatsApp message text
        $message = "New Shipping Enquiry:\n";
        $message .= "From: $from\n";
        $message .= "To: $toid\n";
        $message .= "Weight: $weight\n";
        $message .= "Type: $type\n";
        $message .= "Phone: $fullmobile\n";
        
        if (!empty($email)) {
            $message .= "Email: $email\n";
        }
        
        
                 $payload = json_encode([
                    "messageType" => "text",
                    "requestType" => "POST",
                    "token" => "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1aWQiOiJ6aWFUR1ZpM0F0Q2x0cm02YlN2ZFlsdWIxdGJtYTlEYyIsInJvbGUiOiJ1c2VyIiwiaWF0IjoxNzQ3Nzk2ODc3fQ.svuX_4OUAn2W3-jqVlbwmnjowzgf3XvGfJDF_EHTjGE",
                    "from" => "919498323580",
                    "to" => "919380839266",
                    "text" => $message
                ]);
            
                $curl = curl_init();
            
                curl_setopt_array($curl, array(
                    CURLOPT_URL => 'https://whats.mycourierapp.com/api/qr/rest/send_message',
                    CURLOPT_RETURNTRANSFER => true,
                    CURLOPT_ENCODING => '',
                    CURLOPT_MAXREDIRS => 10,
                    CURLOPT_TIMEOUT => 0,
                    CURLOPT_FOLLOWLOCATION => true,
                    CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_1_1,
                    CURLOPT_CUSTOMREQUEST => 'POST',
                    CURLOPT_POSTFIELDS => $payload,
                    CURLOPT_HTTPHEADER => array(
                        'Content-Type: application/json'
                    ),
                ));
            
                $response = curl_exec($curl);
                curl_close($curl);
    

}

            ?>         
</tbody>
  </table>
  
    </div>
</div>



      </div>
    </div>
	
	<script>
	    function onRowClick(tableId, callback) {
    var table = document.getElementById(tableId),
        rows = table.getElementsByTagName("tr"),
        i;
    for (i = 0; i < rows.length; i++) {
        table.rows[i].onclick = function (row) {
            return function () {
                callback(row);
            };
        }(table.rows[i]);
    }
};
 
onRowClick("my-table-id", function (row){
    var name = row.getElementsByTagName("td")[1].innerHTML;
      var rate = row.getElementsByTagName("td")[2].innerHTML;
      var weight = '<?php echo $_POST['weight'] ?>';
       var phone = '<?php echo $_POST['phone'] ?>';
    
       var country = '<?php echo $cno ?>';
    //document.getElementById('click-response').innerHTML = value + " clicked!";
    var message = "Enquiere Website - Uniex.in \n country :"+country+"\nWeight : "+weight+"\nrate :"+rate +"\nname :"+name+"\nphone :"+phone;
    console.log("value>>", name+rate+weight+country  +message);
    window.location.href = "/home/booking/?from=India&toid="+country+"&weight="+weight+'&rate='+rate+'&phone='+phone;
    var url ="http://uniexgo.com/whats/api/send.php?token=1777&no=Website-enquire&text="+encodeURI(message);
    
//alert("Your Booking Received. We Will Contact you Shortly");
});
	</script>
	<br/<br/>
	
	<div class=" p-3" style="background-image:url(<?php echo base_url(); ?>public/uploads/<?php echo $sliders[0]['photo']; ?>);" >

        <div class="row">
                <div class="col-md-12">
                    <div class="card card-info ">
                        <div class="card-body">
                            <form action='http://uniexcourierandcargo.com/Track/tracking/' action='get'>
                                <div class="form-track-group input-group col-12">
                                    <div class="container">
                                        <h4 class="text-success">Track your Shipment</h4>
                                        <i style="font-size:24px" class="fa p-3">&#xf029;</i>
                                        <input class="inp col-10" name='awb' placeholder="Track your shipment" required/>
                                        <p>Separate multiple tracking numbers with a space or comma. </p>
                                    </div>
                                    <br>
                                    <div class="button-df">
                                        <button type="submit" class="btn btn-success" id="submit_btn"> Search </button>
                                    </div>
                                 </div>
                            </form>
                        </div>
                    </div>
                </div>

        </div>
    </div>