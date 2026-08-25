<?php
include('../connection.php');
 include("session_making.php");
 ?>

<script language="JavaScript" src="calendar_eu.js"></script>
<link rel="stylesheet" href="calendar.css" />
<script language="javascript" src="showcalendar.js"></script>

<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />


<body>
<table width="900" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="center" valign="top"></td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="100%" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Invoice Reports</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <br/><form id="form1" name="form1" method="post" >
          <table width="300" border="0" cellspacing="0" cellpadding="0">

            <tr>
              <td width="123" height="30" align="left" valign="middle" class="formtxt">Company Name</td>
              <td width="177" height="30"><label>
              <select name="incnam" id="incnam">
               <option value="" selected>-[select]-</option>
                 <?php
												$qry="select * from t_cust_details";
												$sql=mysql_query($qry);
												while($rows=mysql_fetch_array($sql))
												{
												$nam=$rows['f_comp_name'];
												$idd=$rows['f_cust_id'];
												echo "<option value='$idd'>$nam</option>";												
                                            } ?>
                </select>
              </label></td>
            </tr>
            <tr>
              <td height="30" align="left" valign="middle" class="formtxt">AWB no</td>
              <td height="30"><label>
                <input name="inawno" type="text" id="inawno" size="15">
              </label></td>
            </tr>
            <tr>
              <td height="30" colspan="2" align="center" valign="middle" class="formtxt"><label>
                <input type="submit" name="inreearch" id="inreearch" value="Search" />
              </label></td>
              </tr>
          </table><br/>
         <?php 
					include('../connection.php');
					/*****Table shows only when update button would be clicked ******/
					if(isset($_REQUEST['inreearch']))
					{ 
					$name=$_REQUEST['incnam'];
					$awno=$_REQUEST['inawno'];
					
					 
					
				 $search = "select sh.*,aw.*,cu.*,ve.* from t_ship_details AS sh LEFT JOIN t_country AS aw ON aw.f_counid=sh.f_destination LEFT JOIN t_cust_details AS cu ON cu.f_cust_id=sh.f_company LEFT JOIN t_vendor_details AS ve ON ve.f_vendor_id=sh.f_vendornam where sh.f_inno!=''";
				
				//$search = "select sh.*,inv.* from t_ship_details AS sh LEFT JOIN t_invoice AS inv ON sh.f_company=inv.f_companyname  where sh.f_ship_id!=''";
				
				    if($name!='')
					{
					  $search=$search." and sh.f_company='$name'";
					}
					elseif($awno!='')
					{
					  $search=$search." and sh.f_awb_no='$awno'";
					}
					
					elseif($awno!='' && $name!='')
					{
					   $search=$search." and sh.f_company='$name' and sh.f_awb_no='$awno'";
					}
					elseif( $awbno=="" && $name==""){  $search=$search."Record is not found";}
					
					//echo $search;
					$search_qry=mysql_query($search);

					$rw=mysql_num_rows($search_qry);
					if($rw>0)
					{
  					?>
          <table width="98%" border="0" align="center" cellpadding="0" cellspacing="0" style="border:1px #dfdfdf solid;">
            <tr>
              <td width="8%" align="center" valign="top" class="tttxp" id="boordow"><span class="formtxt">Sl.No</span></td>
              <td width="8%" align="center" valign="top" class="tttxp" id="boordow">Awb No</td>
              <td width="8%" align="center" valign="top" class="tttxp" id="boordow">Invoice No</td>
              <td width="10%" height="30" align="center" valign="top" class="tttxp" id="boordow">Company</td>
              <td width="8%" height="30" align="center" valign="top" class="tttxp" id="boordow">Origin</td>
              <td width="10%" height="30" align="center" valign="top" class="tttxp" id="boordow">Destination</td>
              <td width="7%" height="30" align="center" valign="top" class="tttxp" id="boordow">Package</td>
              <td width="11%" align="center" valign="top" class="tttxp" id="boordow">View</td>
              </tr>
            <?php
			
			    $xx=1;
				while($rows=mysql_fetch_array($search_qry))
						{				
		        $xxx=$xx++;
				 $aa=$rows['f_awb_no'];
				 $invoi=$rows['f_inno'];
				$company=$rows['f_comp_name'];
				$ori=$rows['f_origin'];
				$dest=$rows['f_destination'];
				$charg=$rows['f_charged_weight'];
				$dat=$rows['f_booking_date'];
				$pac=$rows['f_stuff_type'];
				$cons=$rows['f_consignee_name'];
				$ven=$rows['f_vendor'];
				$wei=$rows['f_charged_weight'];
				$tot=$rows['f_total_amount'];
			    $cid=$rows['f_ship_id'];
				$ra=$rows['f_rateby'];
			?>
            <tr>
              <td align="center" valign="middle" class="tttxppp" id="boordow"><?php echo $xxx;?></td>
              <td align="center" valign="middle" class="tttxppp" id="boordow"><?php echo $aa;?></td>
              <td align="center" valign="middle" class="tttxppp" id="boordow"><?php echo $invoi;?></td>
              <td height="45" align="center" valign="middle" class="tttxppp" id="boordow"><?php echo $company;?></td>
              <td height="45" align="center" valign="middle" class="tttxppp" id="boordow"><?php echo $ori;?></td>
              <?php
												       if($ra=="Zone")
													   {
													      
													       $sel = "select * from t_zone_country where f_conid='$dest'";
														   $fet = mysql_query($sel);
														   $fetc = mysql_fetch_array($fet);
														   $sr=$fetc['f_zocountry'];
												              
												     }
                                                       elseif($ra=="Special")
													   {
													      
													       $sel1 = "select * from t_country where f_counid='$dest'";
														   $fet1 = mysql_query($sel1);
														   $fetc1 = mysql_fetch_array($fet1); 
														   $sr=$fetc1['f_country']; 
														  } 
														  ?>
              <td height="45" align="center" valign="middle" class="tttxppp" id="boordow"><?php echo $sr;?></td>
              <td height="45" align="center" valign="middle" class="tttxppp" id="boordow"><?php echo $pac;?></td>
              <td height="45" align="center" valign="middle" class="tttxppp" id="boordow"><a href="invoice_reprint.php?inid=<?php echo $invoi; ?>" class="gr">view</a></td>
              </tr>
            <?php
			
			}
			?>
          </table>
          <br />
          <?php
                        }
						}// rw if 
                        else// rw else
                        {
                        echo "No Records Are Found";
                        }
                                                ?>
          <br />
        </form>          </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg">&nbsp;</td>
        <td align="left" valign="top" class="tbdowrit">&nbsp;</td>
      </tr>
    </table></td>
  </tr>
  <tr>
    <td align="center" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="center" valign="top"><?php include("admin_footer.php");?></td>
  </tr>
</table>
</body>
</html>
